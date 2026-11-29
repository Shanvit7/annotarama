// Threading plumbing: the only place in the app that touches the Worker API.
// A caller names a worker constructor and a payload; this module owns creation,
// request ids, reply routing and teardown.
//
// Protocol: the page posts `{ ...payload, id }`, the worker replies with
// `{ id, result }` or `{ id, error }`.
type WorkerConstructor = new () => Worker;

type PendingRequest = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
};

type WorkerHost = {
	worker: Worker;
	pending: Map<number, PendingRequest>;
};

const hosts = new Map<WorkerConstructor, WorkerHost>();
let nextRequestId = 0;

const failAll = (host: WorkerHost, message: string) => {
	for (const request of host.pending.values()) {
		request.reject(new Error(message));
	}
	host.pending.clear();
};

const getHost = (WorkerClass: WorkerConstructor): WorkerHost => {
	const existing = hosts.get(WorkerClass);
	if (existing) {
		return existing;
	}

	const worker = new WorkerClass();
	const host: WorkerHost = { worker, pending: new Map() };
	worker.onmessage = (
		event: MessageEvent<{ id: number; result?: unknown; error?: string }>,
	) => {
		const request = host.pending.get(event.data.id);
		if (!request) {
			return;
		}
		host.pending.delete(event.data.id);
		if (event.data.error) {
			request.reject(new Error(event.data.error));
			return;
		}
		request.resolve(event.data.result);
	};
	const fail = (message: string) => {
		hosts.delete(WorkerClass);
		worker.terminate();
		failAll(host, message);
	};
	worker.onerror = (event) => fail(event.message || "Worker failed");
	worker.onmessageerror = () => fail("Worker reply could not be read");

	hosts.set(WorkerClass, host);
	return host;
};

// Runs one job on `WorkerClass`, starting that worker on first use.
export const runInWorker = async <T>(
	WorkerClass: WorkerConstructor,
	payload: Record<string, unknown>,
	transfer: Transferable[] = [],
	timeoutMs = 15_000,
): Promise<T> => {
	const host = getHost(WorkerClass);
	return await new Promise<T>((resolve, reject) => {
		const id = ++nextRequestId;
		const timer = setTimeout(() => {
			hosts.delete(WorkerClass);
			host.worker.terminate();
			failAll(host, "Image processing timed out");
		}, timeoutMs);
		host.pending.set(id, {
			resolve: (value) => {
				clearTimeout(timer);
				resolve(value as T);
			},
			reject: (error) => {
				clearTimeout(timer);
				reject(error);
			},
		});
		try {
			host.worker.postMessage({ ...payload, id }, transfer);
		} catch (error) {
			host.pending.delete(id);
			clearTimeout(timer);
			reject(error);
		}
	});
};
