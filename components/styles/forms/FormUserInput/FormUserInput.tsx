/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * FormUserInput style — render-only file.
 *
 * `form-log`, `form-record`, and `entry-record-form` reuse the same component.
 * Submit mode is decided by `isLog`. Create vs edit for record forms is driven
 * entirely by backend `section_data` hydration (`load_record_from` on
 * `entry-record-form` leaves create routes empty and edit routes prefilled).
 *
 * Inside an `entry-form-list` the list is the form (`FormListFormContext`):
 * which record is edited (or that a new one is created), the values the server
 * sent for it and the version the save is based on. Submits use
 * `section_id = <list id>`. The form still draws the list's input children.
 */

import { useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import {
    colorToHex,
    flattenFormRecordPrefillValues,
    parseFormRecordPrefill,
    type TMobileSystemTextKey,
} from '@tpfwb/shared';

import type { IStyleProps } from '@/components/renderer/types';
import { Children } from '@/components/renderer/Children';
import { buildSectionClasses } from '@/styles/sectionClasses';
import { readField, readBooleanField, useInterpolatedField } from '@/components/renderer/useField';
import { useAppColors } from '@/hooks/useAppColors';
import { useSystemText } from '@/providers/SystemTextsProvider';
import { useAuthStore } from '@/stores/authStore';
import { useLanguageStore } from '@/stores/languageStore';

import { FormContext } from '../FormContext';
import { useFormListForm } from '../FormListFormContext';
import { collectFormFields } from '../formFields';
import type { IFormBaseProps } from './FormUserInput.types';
import { useFormController } from './FormUserInput.hooks';
import { OnBehalfPicker } from './OnBehalfPicker';
import { styles } from './FormUserInput.styles';

const ON_BEHALF_PERMISSION = 'form.on_behalf';

/** The words of the on-behalf picker (system texts `mobile.form_user_input.on_behalf_*`). */
const ON_BEHALF_LABEL_KEYS = {
    title: 'mobile.form_user_input.on_behalf_title',
    search: 'mobile.form_user_input.on_behalf_search',
    clear: 'mobile.form_user_input.on_behalf_clear',
    self: 'mobile.form_user_input.on_behalf_self',
    empty: 'mobile.form_user_input.on_behalf_empty',
    loadFailed: 'mobile.form_user_input.on_behalf_load_failed',
    previous: 'mobile.form_user_input.on_behalf_previous',
    next: 'mobile.form_user_input.on_behalf_next',
    close: 'mobile.form_user_input.on_behalf_close',
    pick: 'mobile.form_user_input.on_behalf_pick',
} as const satisfies Record<string, TMobileSystemTextKey>;

/** Maps the shared size token to RN padding + font size. */
const SIZE_PADDING: Record<string, { v: number; h: number; font: number }> = {
    xs: { v: 6, h: 12, font: 13 },
    sm: { v: 10, h: 16, font: 14 },
    md: { v: 12, h: 20, font: 16 },
    lg: { v: 14, h: 24, font: 18 },
    xl: { v: 16, h: 28, font: 20 },
};

/** Maps the shared radius token to an RN borderRadius. */
const RADIUS_VALUE: Record<string, number> = {
    none: 0,
    xs: 2,
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
};

/** Maps the shared button-row position to an RN justifyContent. */
const POSITION_JUSTIFY: Record<string, 'flex-start' | 'center' | 'flex-end' | 'space-between'> = {
    left: 'flex-start',
    'flex-start': 'flex-start',
    center: 'center',
    right: 'flex-end',
    'flex-end': 'flex-end',
    apart: 'space-between',
    'space-between': 'space-between',
};

function FormBase({ section, values, isLog }: IFormBaseProps): React.ReactElement {
    const t = useSystemText();
    const formName = readField<string>(section, 'name') ?? `form-${section.id}`;
    const saveLabel = useInterpolatedField(section, 'btn_save_label', values) || t('mobile.form_user_input.submit');
    const updateLabel = useInterpolatedField(section, 'btn_update_label', values) || saveLabel;
    const cancelLabel = useInterpolatedField(section, 'btn_cancel_label', values);
    const successMessage = useInterpolatedField(section, 'alert_success', values);
    const errorMessage = useInterpolatedField(section, 'alert_error', values);
    const cancelUrl = useInterpolatedField(section, 'btn_cancel_url', values);
    const redirectOnSave = useInterpolatedField(section, 'redirect_on_save', values);
    const ajax = readBooleanField(section, 'ajax', true);

    // Optional auto-styled heading + localizable alert titles + confirm dialog.
    const formTitle = useInterpolatedField(section, 'title', values);
    const formDescription = useInterpolatedField(section, 'description', values);
    const alertSuccessTitle = useInterpolatedField(section, 'alert_success_title', values) || t('mobile.form_user_input.alert_success_title');
    const alertErrorTitle = useInterpolatedField(section, 'alert_error_title', values) || t('mobile.form_user_input.alert_error_title');
    const confirmSubmit = readBooleanField(section, 'confirm_submit', false);
    const confirmMessage = useInterpolatedField(section, 'confirm_message', values) || t('mobile.form_user_input.confirm_message');
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [onBehalfOfUserId, setOnBehalfOfUserId] = useState<number | null>(null);
    const colors = useAppColors();
    const permissions = useAuthStore((s) => s.user?.permissions);
    const allowOnBehalf = readBooleanField(section, 'allow_on_behalf', false);
    const canOnBehalf = allowOnBehalf
        && Array.isArray(permissions)
        && permissions.includes(ON_BEHALF_PERMISSION);
    const onBehalfLabels = useMemo(() => ({
        title: t(ON_BEHALF_LABEL_KEYS.title),
        search: t(ON_BEHALF_LABEL_KEYS.search),
        clear: t(ON_BEHALF_LABEL_KEYS.clear),
        self: t(ON_BEHALF_LABEL_KEYS.self),
        empty: t(ON_BEHALF_LABEL_KEYS.empty),
        loadFailed: t(ON_BEHALF_LABEL_KEYS.loadFailed),
        previous: t(ON_BEHALF_LABEL_KEYS.previous),
        next: t(ON_BEHALF_LABEL_KEYS.next),
        close: t(ON_BEHALF_LABEL_KEYS.close),
        pick: t(ON_BEHALF_LABEL_KEYS.pick),
    }), [t]);

    // RF-21 — shared button knobs (same fields the web Mantine form reads).
    // The authored value is a Mantine token (the seed default is `blue`), so it
    // must go through `colorToHex` — passing it raw to RN renders the literal CSS
    // colour (e.g. `blue` => #0000FF). Falls back to the theme primary.
    const saveColor = colorToHex(readField<string>(section, 'btn_save_color') ?? '', colors.isDark ? 5 : 6) || colors.primary;
    const cancelColorRaw = readField<string>(section, 'btn_cancel_color');
    const cancelColor = cancelColorRaw ? colorToHex(cancelColorRaw, colors.isDark ? 5 : 6) : undefined;
    const order = readField<string>(section, 'buttons_order') || 'save-cancel';
    const position = readField<string>(section, 'buttons_position') || 'space-between';
    const size = readField<string>(section, 'buttons_size') || 'sm';
    const radius = readField<string>(section, 'buttons_radius') || 'sm';
    const variant = readField<string>(section, 'buttons_variant') || 'filled';

    // The backend requires `page_id` to run the page-access check on submit;
    // `PageRenderer` seeds it into the interpolation values (same as `register`).
    const pageId = typeof values.page_id === 'number' ? values.page_id : Number(values.page_id);

    const languageId = useLanguageStore((s) => s.languageId);

    // Inside a list the list decides which record is edited and what it starts
    // with; the values it sends replace whatever the page payload would prefill.
    const listForm = useFormListForm();
    const insideList = listForm !== null;
    const listRecordId = listForm?.recordId ?? null;
    const listPrefill = listForm?.prefill ?? null;

    const { recordId: existingRecordId, recordVersion: existingRecordVersion, values: initialValues } = useMemo(() => {
        if (insideList) {
            if (listRecordId === null) {
                return { recordId: null, recordVersion: null, values: {} };
            }
            // The list sends plain values (already in the visitor's language): one row without a language.
            const sectionData = Array.isArray(listPrefill)
                ? listPrefill
                : listPrefill && typeof listPrefill === 'object'
                  ? [{ record_id: listRecordId, id_languages: null, ...listPrefill }]
                  : [];
            const fromList = parseFormRecordPrefill({
                ...(section as object),
                section_data: sectionData,
            });
            const flat =
                fromList.recordId === listRecordId
                    ? flattenFormRecordPrefillValues(fromList.values, languageId)
                    : {};
            // File cells are omitted by flatten; keep a non-empty name so required
            // checks and FileInput can show the stored file (contract 4).
            if (fromList.recordId === listRecordId) {
                for (const [key, value] of Object.entries(fromList.values)) {
                    if (value && typeof value === 'object' && !Array.isArray(value) && 'files' in value) {
                        const files = (value as { files: { name?: string }[] }).files;
                        if (Array.isArray(files) && files[0]?.name) {
                            flat[key] = files[0].name;
                        }
                    }
                }
            }
            return {
                recordId: listRecordId,
                // A list names the version itself (`listForm.expectedVersion`).
                recordVersion: null,
                values: flat,
            };
        }
        const prefill = parseFormRecordPrefill(section as Parameters<typeof parseFormRecordPrefill>[0]);
        return {
            recordId: prefill.recordId,
            // The version the page was built with: a save of this record names it.
            recordVersion: prefill.version ?? null,
            values: flattenFormRecordPrefillValues(prefill.values, languageId),
        };
    }, [section, languageId, insideList, listRecordId, listPrefill]);
    const fields = useMemo(
        () => collectFormFields((section as { children?: unknown }).children),
        [section],
    );
    const updatesRecord = existingRecordId !== null && (insideList || !isLog);
    const hydrationKey = `${section.id}:${existingRecordId ?? 'create'}`;

    const { ctx, isSubmitting, resultMessage, resultIsError, onSubmit, onCancel } = useFormController({
        sectionId: section.id,
        pageId,
        formName,
        isLog,
        existingRecordId,
        existingRecordVersion,
        initialValues,
        successMessage,
        errorMessage,
        cancelUrl,
        redirectOnSave,
        ajax,
        fields,
        listForm,
        onBehalfOfUserId: canOnBehalf ? onBehalfOfUserId : null,
    });

    const pad = SIZE_PADDING[size] ?? SIZE_PADDING.sm;
    const br = RADIUS_VALUE[radius] ?? RADIUS_VALUE.sm;
    const justifyContent = POSITION_JUSTIFY[position] ?? 'space-between';
    const isFilled = variant === 'filled';

    const submitButton = (
        <Pressable
            key="submit"
            onPress={() => {
                if (confirmSubmit) {
                    setConfirmOpen(true);
                } else {
                    void onSubmit();
                }
            }}
            disabled={isSubmitting}
            accessibilityRole="button"
            accessibilityLabel={updatesRecord ? updateLabel : saveLabel}
            accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
            style={{
                minHeight: 44,
                justifyContent: 'center',
                paddingVertical: pad.v,
                paddingHorizontal: pad.h,
                borderRadius: br,
                backgroundColor: isFilled ? saveColor : 'transparent',
                borderWidth: isFilled ? 0 : 1,
                borderColor: saveColor,
                opacity: isSubmitting ? 0.6 : 1,
            }}
        >
            <Text style={{ color: isFilled ? '#fff' : saveColor, fontWeight: '600', fontSize: pad.font }}>
                {updatesRecord ? updateLabel : saveLabel}
            </Text>
        </Pressable>
    );

    const cancelButton = cancelLabel ? (
        <Pressable
            key="cancel"
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
            style={{
                minHeight: 44,
                justifyContent: 'center',
                paddingVertical: pad.v,
                paddingHorizontal: pad.h,
                borderRadius: br,
                borderWidth: 1,
                borderColor: cancelColor || colors.border,
            }}
        >
            <Text style={{ color: cancelColor || colors.text, fontWeight: '600', fontSize: pad.font }}>{cancelLabel}</Text>
        </Pressable>
    ) : null;

    // `save-cancel` => save first; `cancel-save` => cancel first (matches the web order knob).
    const actionButtons = order === 'cancel-save' ? [cancelButton, submitButton] : [submitButton, cancelButton];

    return (
        <View key={hydrationKey} className={buildSectionClasses(section)}>
            {(formTitle || formDescription) ? (
                <View style={{ marginBottom: 12, gap: 4 }}>
                    {formTitle ? (
                        <Text style={{ fontSize: 20, fontWeight: '700', color: colors.text }}>{formTitle}</Text>
                    ) : null}
                    {formDescription ? (
                        <Text style={{ fontSize: 14, color: colors.textMuted }}>{formDescription}</Text>
                    ) : null}
                </View>
            ) : null}

            {canOnBehalf ? (
                <OnBehalfPicker
                    value={onBehalfOfUserId}
                    onChange={setOnBehalfOfUserId}
                    labels={onBehalfLabels}
                />
            ) : null}

            <FormContext.Provider value={ctx}>
                <Children sections={(section as { children?: never }).children} values={values} />
            </FormContext.Provider>

            <View style={[styles.actions, { justifyContent }]}>{actionButtons}</View>

            {resultMessage ? (
                <View
                    style={{ marginTop: 8, gap: 2 }}
                    accessibilityRole={resultIsError ? 'alert' : undefined}
                    accessibilityLiveRegion="polite"
                >
                    <Text style={[styles.resultBase, resultIsError ? styles.resultError : styles.resultSuccess, { fontWeight: '700' }]}>
                        {resultIsError ? alertErrorTitle : alertSuccessTitle}
                    </Text>
                    <Text style={[styles.resultBase, resultIsError ? styles.resultError : styles.resultSuccess]}>
                        {resultMessage}
                    </Text>
                </View>
            ) : null}

            <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
                <Pressable
                    onPress={() => setConfirmOpen(false)}
                    style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }}
                >
                    <View
                        onStartShouldSetResponder={() => true}
                        style={{ width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: 12, padding: 20, gap: 16 }}
                    >
                        <Text style={{ color: colors.text, fontSize: 16 }}>{confirmMessage}</Text>
                        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 16 }}>
                            <Pressable onPress={() => setConfirmOpen(false)}>
                                <Text style={{ color: colors.textMuted, fontWeight: '600', fontSize: pad.font }}>{cancelLabel || t('mobile.form_user_input.cancel')}</Text>
                            </Pressable>
                            <Pressable onPress={() => { setConfirmOpen(false); void onSubmit(); }}>
                                <Text style={{ color: saveColor, fontWeight: '600', fontSize: pad.font }}>{saveLabel}</Text>
                            </Pressable>
                        </View>
                    </View>
                </Pressable>
            </Modal>
        </View>
    );
}

export function FormLog(props: IStyleProps): React.ReactElement {
    return <FormBase {...props} isLog />;
}

export function FormRecord(props: IStyleProps): React.ReactElement {
    return <FormBase {...props} isLog={false} />;
}

export function FormEntryRecordForm(props: IStyleProps): React.ReactElement {
    // Prefill comes from backend `section_data` when `load_record_from` resolves
    // a route record id; create routes arrive with empty `section_data`.
    return <FormBase {...props} isLog={false} />;
}
