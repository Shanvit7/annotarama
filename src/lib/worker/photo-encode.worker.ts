// Worker-side JPEG encoding. Speaks the protocol from ./host.ts.
type EncodeRequest = {
	id: number;
	bitmap: ImageBitmap;
	quality: number;
};

type EncodeReply = { id: number; result?: Blob; error?: string };

const scope = self as unknown as {
	onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null;
	postMessage: (message: EncodeReply) => void;
};

scope.onmessage = async (event) => {
	const { id, bitmap, quality } = event.data;
	try {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext("2d");
		if (!context) {
			throw new Error("OffscreenCanvas 2D context unavailable");
		}
		context.drawImage(bitmap, 0, 0);
		bitmap.close();
		const result = await canvas.convertToBlob({
			type: "image/jpeg",
			quality,
		});
		scope.postMessage({ id, result });
	} catch (error) {
		scope.postMessage({
			id,
			error: error instanceof Error ? error.message : "Photo encoding failed",
		});
	}
};
