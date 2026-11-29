const savesByDraft = new Map<string, Promise<void>>();

export const enqueueAnnotationSave = async <T>(
	draftId: string,
	save: () => Promise<T>,
) => {
	const previousSave = savesByDraft.get(draftId) ?? Promise.resolve();
	const pendingSave = previousSave.catch(() => {}).then(save);
	const queueTail = pendingSave.then(
		() => undefined,
		() => undefined,
	);
	savesByDraft.set(draftId, queueTail);
	try {
		return await pendingSave;
	} finally {
		if (savesByDraft.get(draftId) === queueTail) savesByDraft.delete(draftId);
	}
};
