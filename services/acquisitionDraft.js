// Serialize writes so an older save can never overwrite a newer save or a clear.
export function createAcquisitionDraft(storage, key, onError = () => {}) {
    let queue = Promise.resolve();
    let cleared = false;
    const enqueue = (operation) => {
        queue = queue.then(operation).catch(onError);
        return queue;
    };
    return {
        async load() {
            const [recovery, saved] = await Promise.all([storage.getItem(`${key}:recovery`), storage.getItem(key)]);
            for (const raw of [recovery, saved]) {
                try {
                    const draft = raw && JSON.parse(raw);
                    if (draft?.version === 1 && draft.data?.form) return draft.data;
                } catch { /* Try the last committed draft if recovery is damaged. */ }
            }
            return null;
        },
        save(data, recovery = false) {
            if (cleared) return queue;
            const value = JSON.stringify({ version: 1, savedAt: Date.now(), data });
            return enqueue(() => storage.setItem(recovery ? `${key}:recovery` : key, value));
        },
        clear() {
            cleared = true;
            return enqueue(() => storage.multiRemove([key, `${key}:recovery`]));
        },
    };
}
