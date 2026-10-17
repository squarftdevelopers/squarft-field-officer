import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAcquisitionDraft } from '../services/acquisitionDraft';

export default function useAcquisitionDraft(accountId, snapshot, restore) {
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const latest = useRef(snapshot);
    const restoreRef = useRef(restore);
    const timer = useRef(null);
    const loaded = useRef(false);
    const store = useMemo(() => createAcquisitionDraft(AsyncStorage, `acquisition-draft:v1:${accountId}`, () => {
        setError('Draft could not be saved on this device.');
    }), [accountId]);

    useEffect(() => { latest.current = snapshot; restoreRef.current = restore; });
    useEffect(() => {
        let active = true;
        loaded.current = false;
        store.load().then((data) => {
            if (!active) return;
            if (data) restoreRef.current(data);
            loaded.current = true;
            setReady(true);
        }).catch(() => {
            if (active) setError('Could not load your draft. Reopen this form to retry.');
        });
        return () => { active = false; };
    }, [store]);

    const serialized = JSON.stringify(snapshot);
    useEffect(() => {
        if (!ready) return;
        const data = JSON.parse(serialized);
        store.save(data, true); // Immediate recovery journal, including single-letter edits.
        timer.current = setTimeout(() => store.save(data), 2000);
        return () => clearTimeout(timer.current);
    }, [serialized, ready, store]);

    useEffect(() => {
        const flush = () => {
            clearTimeout(timer.current);
            if (loaded.current) return store.save(latest.current);
        };
        const subscription = AppState.addEventListener('change', (state) => {
            if (state !== 'active') flush();
        });
        return () => { subscription.remove(); flush(); };
    }, [store]);

    return { ready, error, flush: () => store.save(latest.current), clear: () => { clearTimeout(timer.current); return store.clear(); } };
}
