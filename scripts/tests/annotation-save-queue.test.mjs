import assert from "node:assert/strict";
import { test } from "node:test";
import { enqueueAnnotationSave } from "@/lib/annotations/save-queue.ts";

test("serializes saves per draft and continues after failed save", async () => {
	const events = [];
	let releaseFirst;
	const first = enqueueAnnotationSave(
		"draft-a",
		() =>
			new Promise((resolve) => {
				events.push("first:start");
				releaseFirst = () => {
					events.push("first:end");
					resolve();
				};
			}),
	);
	const second = enqueueAnnotationSave("draft-a", async () => {
		events.push("second:start");
	});
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(events, ["first:start"]);
	releaseFirst();
	await Promise.all([first, second]);
	assert.deepEqual(events, ["first:start", "first:end", "second:start"]);

	await assert.rejects(
		enqueueAnnotationSave("draft-a", async () => {
			throw new Error("save failed");
		}),
		/save failed/,
	);
	await enqueueAnnotationSave("draft-a", async () => {
		events.push("after:failure");
	});
	assert.equal(events.at(-1), "after:failure");
});
