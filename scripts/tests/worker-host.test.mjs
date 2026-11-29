import assert from "node:assert/strict";
import test from "node:test";
import { runInWorker } from "@/lib/worker/host.ts";

test("worker timeout rejects pending work, terminates and allows a fresh worker", async () => {
	const instances = [];
	class Worker {
		terminated = false;
		postMessage = (data) => {
			this.request = data;
		};
		terminate = () => {
			this.terminated = true;
		};
		constructor() {
			instances.push(this);
		}
	}
	const first = runInWorker(Worker, {}, [], 20);
	const second = runInWorker(Worker, {}, [], 1_000);
	await Promise.all([
		assert.rejects(first, /Image processing timed out/),
		assert.rejects(second, /Image processing timed out/),
	]);
	assert.equal(instances[0].terminated, true);
	const recovered = runInWorker(Worker, {}, [], 1_000);
	assert.equal(instances.length, 2);
	instances[1].onmessage({
		data: { id: instances[1].request.id, result: "ok" },
	});
	assert.equal(await recovered, "ok");
});

test("unreadable worker reply rejects rather than leaving loading stuck", async () => {
	let worker;
	class Worker {
		postMessage = () => {};
		terminate = () => {};
		constructor() {
			worker = this;
		}
	}
	const result = runInWorker(Worker, {});
	worker.onmessageerror();
	await assert.rejects(result, /Worker reply could not be read/);
});

test("postMessage failure cleans up its pending request and timer", async () => {
	class Worker {
		postMessage = () => {
			throw new Error("Cannot clone frame");
		};
	}
	await assert.rejects(runInWorker(Worker, {}), /Cannot clone frame/);
});
