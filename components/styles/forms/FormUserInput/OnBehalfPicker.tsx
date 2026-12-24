/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Participant picker for on-behalf writes (contract C6). Shown when the form
 * has `allow_on_behalf` and the signed-in person holds `form.on_behalf`. Search
 * and paging go through `GET /users/managed`; the chosen public id is sent as
 * `on_behalf_of` on save.
 */

import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from 'react-native';
import type { IManagedUserItem } from '@tpfwb/shared';

import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';
import { searchManagedUsers } from '@/services/managedUsersService';

const PAGE_SIZE = 20;
const SEARCH_WAIT_MS = 350;

export interface IOnBehalfPickerProps {
    /** The participant chosen for this write, or null when writing as oneself. */
    value: string | null;
    onChange: (userId: string | null) => void;
    /** Labels; English defaults when the app has no translation yet. */
    labels: {
        title: string;
        search: string;
        clear: string;
        self: string;
        empty: string;
        loadFailed: string;
        previous: string;
        next: string;
        close: string;
        pick: string;
    };
}

/**
 * Compact control: the chosen label (or "Myself"), opens a searchable sheet of
 * managed participants.
 */
export function OnBehalfPicker({ value, onChange, labels }: IOnBehalfPickerProps): React.ReactElement {
    const colors = useAppColors();
    const t = useSystemText();
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');
    const [page, setPage] = useState(1);
    const [items, setItems] = useState<IManagedUserItem[]>([]);
    const [total, setTotal] = useState(0);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [chosenLabel, setChosenLabel] = useState<string | null>(null);

    useEffect(() => {
        const handle = setTimeout(() => setDebounced(search.trim()), SEARCH_WAIT_MS);
        return () => clearTimeout(handle);
    }, [search]);

    const shownChosenLabel = value === null ? null : chosenLabel;

    const load = useCallback(async (term: string, pageNumber: number) => {
        setBusy(true);
        setFailed(false);
        try {
            const data = await searchManagedUsers({
                search: term === '' ? undefined : term,
                page: pageNumber,
                page_size: PAGE_SIZE,
            });
            setItems(data.items);
            setTotal(data.total);
            setPage(data.page);
        } catch {
            setItems([]);
            setTotal(0);
            setFailed(true);
        } finally {
            setBusy(false);
        }
    }, []);

    useEffect(() => {
        if (!open) {
            return undefined;
        }
        let cancelled = false;
        void (async () => {
            await Promise.resolve();
            if (!cancelled) await load(debounced, 1);
        })();
        return () => {
            cancelled = true;
        };
    }, [open, debounced, load]);

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const summary = value === null
        ? labels.self
        : (shownChosenLabel ?? `${t('mobile.form_list.history_actor_user')} ${value}`);

    return (
        <View style={{ marginBottom: 12, gap: 6 }} testID="on-behalf-picker">
            <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>{labels.title}</Text>
            <Pressable
                onPress={() => setOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`${labels.title}: ${summary}`}
                style={{
                    minHeight: 44,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 12,
                    justifyContent: 'center',
                    backgroundColor: colors.surface,
                }}
                testID="on-behalf-picker-open"
            >
                <Text style={{ color: colors.text, fontSize: 15 }}>{summary}</Text>
            </Pressable>

            <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
                    <View
                        style={{
                            maxHeight: '80%',
                            backgroundColor: colors.surface,
                            borderTopLeftRadius: 16,
                            borderTopRightRadius: 16,
                            padding: 16,
                            gap: 12,
                        }}
                        testID="on-behalf-picker-sheet"
                    >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>{labels.pick}</Text>
                            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel={labels.close}>
                                <Text style={{ color: colors.primary, fontWeight: '600' }}>{labels.close}</Text>
                            </Pressable>
                        </View>

                        <TextInput
                            value={search}
                            onChangeText={setSearch}
                            placeholder={labels.search}
                            placeholderTextColor={colors.textMuted}
                            autoCapitalize="none"
                            autoCorrect={false}
                            accessibilityLabel={labels.search}
                            style={{
                                minHeight: 44,
                                borderWidth: 1,
                                borderColor: colors.border,
                                borderRadius: 8,
                                paddingHorizontal: 12,
                                color: colors.text,
                            }}
                            testID="on-behalf-picker-search"
                        />

                        <Pressable
                            onPress={() => {
                                onChange(null);
                                setChosenLabel(null);
                                setOpen(false);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={labels.self}
                            style={{
                                minHeight: 44,
                                justifyContent: 'center',
                                paddingHorizontal: 8,
                                borderRadius: 8,
                                backgroundColor: value === null ? colors.surfaceMuted : 'transparent',
                            }}
                            testID="on-behalf-picker-self"
                        >
                            <Text style={{ color: colors.text, fontWeight: value === null ? '700' : '400' }}>{labels.self}</Text>
                        </Pressable>

                        {busy ? (
                            <ActivityIndicator color={colors.primary} accessibilityLabel={t('mobile.common.loading')} />
                        ) : null}
                        {failed ? (
                            <Text style={{ color: colors.danger ?? '#c92a2a' }}>{labels.loadFailed}</Text>
                        ) : null}
                        {!busy && !failed && items.length === 0 ? (
                            <Text style={{ color: colors.textMuted }}>{labels.empty}</Text>
                        ) : null}

                        <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
                            {items.map((item) => {
                                const selected = value === item.id;
                                return (
                                    <Pressable
                                        key={item.id}
                                        onPress={() => {
                                            onChange(item.id);
                                            setChosenLabel(item.label);
                                            setOpen(false);
                                        }}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected }}
                                        accessibilityLabel={item.label}
                                        style={{
                                            minHeight: 44,
                                            justifyContent: 'center',
                                            paddingHorizontal: 8,
                                            borderRadius: 8,
                                            backgroundColor: selected ? colors.surfaceMuted : 'transparent',
                                        }}
                                        testID={`on-behalf-picker-item-${item.id}`}
                                    >
                                        <Text style={{ color: colors.text, fontWeight: selected ? '700' : '400' }}>
                                            {item.label}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </ScrollView>

                        {totalPages > 1 ? (
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Pressable
                                    onPress={() => void load(debounced, Math.max(1, page - 1))}
                                    disabled={page <= 1 || busy}
                                    accessibilityRole="button"
                                    accessibilityLabel={labels.previous}
                                    style={{ opacity: page <= 1 ? 0.4 : 1, minHeight: 44, justifyContent: 'center' }}
                                    testID="on-behalf-picker-previous"
                                >
                                    <Text style={{ color: colors.primary, fontWeight: '600' }}>{labels.previous}</Text>
                                </Pressable>
                                <Text style={{ color: colors.textMuted }}>{`${page} / ${totalPages}`}</Text>
                                <Pressable
                                    onPress={() => void load(debounced, Math.min(totalPages, page + 1))}
                                    disabled={page >= totalPages || busy}
                                    accessibilityRole="button"
                                    accessibilityLabel={labels.next}
                                    style={{ opacity: page >= totalPages ? 0.4 : 1, minHeight: 44, justifyContent: 'center' }}
                                    testID="on-behalf-picker-next"
                                >
                                    <Text style={{ color: colors.primary, fontWeight: '600' }}>{labels.next}</Text>
                                </Pressable>
                            </View>
                        ) : null}

                        {value !== null ? (
                            <Pressable
                                onPress={() => {
                                    onChange(null);
                                    setChosenLabel(null);
                                }}
                                accessibilityRole="button"
                                accessibilityLabel={labels.clear}
                                testID="on-behalf-picker-clear"
                            >
                                <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{labels.clear}</Text>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            </Modal>
        </View>
    );
}
