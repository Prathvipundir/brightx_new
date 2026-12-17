'use client';

import { Archive, ArchiveRestore, Pencil, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal, type MenuItem } from '@/components/ui/overlay';
import { useActionCtx } from '@/lib/resources/ctx';
import type { ActionDef, AnyResource, Ctx } from '@/lib/resources/types';
import { FormFields, validateFields, type Values } from './fields';

type Row = { id: string } & Record<string, unknown>;
type Action = ActionDef<Row>;

const resolve = <A extends unknown[]>(
  value: string | ((...args: A) => string) | undefined,
  ...args: A
) => (typeof value === 'function' ? value(...args) : value);

/** Why a record can't be deleted, or null if it can. */
export function deleteBlocker(resource: AnyResource, row: Row, ctx: Ctx): string | null {
  const rule = resource.canDelete;
  if (rule === undefined || rule === false)
    return rule === false ? 'These records can’t be deleted.' : null;
  if (rule === true) return null;
  if (typeof rule === 'string') return rule;
  const result = rule(row, ctx);
  return result === true ? null : result === false ? 'This record can’t be deleted.' : result;
}

export const canEditRow = (resource: AnyResource, row: Row) =>
  resource.form &&
  resource.canEdit !== false &&
  (typeof resource.canEdit === 'function' ? resource.canEdit(row) : true);

const past = (verb: string) => {
  const v = verb.toLowerCase();
  return (
    ({ hide: 'hidden', show: 'shown' } as Record<string, string>)[v] ??
    (v.endsWith('e') ? `${v}d` : `${v}ed`)
  );
};

const noun = (resource: AnyResource, count: number) =>
  count === 1 ? `this ${resource.singular}` : `${count} ${resource.plural.toLowerCase()}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Built-in toggle (deactivate/activate) and delete, as action definitions. */
export function builtinActions(resource: AnyResource, onDeleted?: () => void): Action[] {
  const actions: Action[] = [];
  const toggle = resource.toggle;
  if (toggle) {
    const off = toggle.deactivateLabel ?? 'Deactivate';
    const on = toggle.activateLabel ?? 'Activate';
    actions.push({
      id: '__deactivate',
      label: off,
      icon: Archive,
      bulk: true,
      visible: (row) => row[toggle.field] !== toggle.off,
      confirm: {
        title: (rows) => `${off} ${noun(resource, rows.length)}?`,
        description: `It stays in your records, and you can ${on.toLowerCase()} it again at any time.`,
        confirmLabel: off,
      },
      run: async (rows, ctx) => {
        await ctx.updateMany(
          resource.key,
          rows.map((r) => r.id),
          { [toggle.field]: toggle.off } as never,
          off.toLowerCase(),
        );
        ctx.toast({
          title: `${capital(rows.length === 1 ? resource.singular : `${rows.length} ${resource.plural.toLowerCase()}`)} ${past(off)}`,
        });
      },
    });
    actions.push({
      id: '__activate',
      label: on,
      icon: ArchiveRestore,
      bulk: true,
      visible: (row) => row[toggle.field] === toggle.off,
      run: async (rows, ctx) => {
        await ctx.updateMany(
          resource.key,
          rows.map((r) => r.id),
          { [toggle.field]: toggle.on } as never,
          on.toLowerCase(),
        );
        ctx.toast({
          title: `${capital(rows.length === 1 ? resource.singular : `${rows.length} ${resource.plural.toLowerCase()}`)} ${past(on)}`,
        });
      },
    });
  }
  if (resource.canDelete !== undefined && resource.canDelete !== false) {
    actions.push({
      id: '__delete',
      label: 'Delete',
      icon: Trash2,
      tone: 'danger',
      bulk: true,
      confirm: {
        title: (rows) => `Delete ${noun(resource, rows.length)}?`,
        description: 'This can’t be undone. The deletion is recorded in the audit log.',
        confirmLabel: 'Delete',
      },
      run: async (rows, ctx) => {
        const blocked = rows
          .map((row) => [row, deleteBlocker(resource, row, ctx)] as const)
          .filter(([, reason]) => reason);
        const allowed = rows.filter((row) => !blocked.some(([b]) => b.id === row.id));
        if (allowed.length)
          await ctx.remove(
            resource.key,
            allowed.map((r) => r.id),
          );
        if (blocked.length) {
          ctx.toast({
            title: `${blocked.length} ${blocked.length === 1 ? resource.singular : resource.plural.toLowerCase()} not deleted`,
            description: blocked[0]![1]!,
            tone: 'error',
          });
        } else {
          ctx.toast({
            title:
              allowed.length === 1
                ? `${capital(resource.singular)} deleted`
                : `${allowed.length} ${resource.plural.toLowerCase()} deleted`,
          });
        }
        if (allowed.length) onDeleted?.();
      },
    });
  }
  return actions;
}

/** Runs actions, showing confirmation or form dialogs where needed. */
export function useActionRunner() {
  const ctx = useActionCtx();
  const [pending, setPending] = useState<{ action: Action; rows: Row[] } | null>(null);
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState(false);

  /** Runs an action, reporting API errors as a toast. Resolves to whether it succeeded. */
  const execute = async (action: Action, rows: Row[], input: Values) => {
    setBusy(true);
    try {
      await action.run(rows, ctx, input);
      return true;
    } catch (error) {
      ctx.toast({ title: `Couldn’t ${action.label.toLowerCase()}`, description: errorMessage(error), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const trigger = (action: Action, rows: Row[]) => {
    if (action.form) {
      setValues(action.form.initial?.(rows, ctx) ?? {});
      setErrors({});
      setPending({ action, rows });
    } else if (action.confirm) {
      setPending({ action, rows });
    } else {
      void execute(action, rows, {});
    }
  };

  const close = () => setPending(null);

  const submit = async () => {
    if (!pending?.action.form || busy) return;
    const found = validateFields(pending.action.form.fields, values, ctx, 'create');
    setErrors(found);
    if (Object.keys(found).length) return;
    if (await execute(pending.action, pending.rows, values)) close();
  };

  let element: ReactNode = null;
  if (pending?.action.form) {
    const form = pending.action.form;
    element = (
      <Modal
        open
        onClose={close}
        title={resolve(form.title, pending.rows)}
        description={
          typeof form.description === 'function'
            ? form.description(pending.rows, ctx)
            : form.description
        }
        footer={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant={pending.action.tone === 'danger' ? 'danger' : 'primary'}
              type="submit"
              form="action-form"
              disabled={busy}
            >
              {form.submitLabel ?? pending.action.label}
            </Button>
          </>
        }
      >
        <form
          id="action-form"
          className="p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <FormFields
            fields={form.fields}
            values={values}
            onChange={(patch) => setValues((prev) => ({ ...prev, ...patch }))}
            errors={errors}
            mode="create"
            ctx={ctx}
          />
        </form>
      </Modal>
    );
  } else if (pending?.action.confirm) {
    const confirm = pending.action.confirm;
    element = (
      <ConfirmDialog
        open
        onClose={close}
        title={resolve(confirm.title, pending.rows) ?? 'Are you sure?'}
        description={resolve(confirm.description, pending.rows)}
        confirmLabel={confirm.confirmLabel ?? pending.action.label}
        tone={
          pending.action.tone === 'danger' || pending.action.id === '__deactivate'
            ? 'danger'
            : 'primary'
        }
        onConfirm={() => void execute(pending.action, pending.rows, {})}
      />
    );
  }

  return { trigger, element, ctx };
}

/** Menu entries for one record: view, edit, custom actions, toggle, delete. */
export function rowMenuItems(
  resource: AnyResource,
  row: Row,
  ctx: Ctx,
  trigger: (action: Action, rows: Row[]) => void,
  options: { includeView?: boolean; onDeleted?: () => void; excludePrimary?: boolean } = {},
): MenuItem[] {
  const items: MenuItem[] = [];
  if (options.includeView)
    items.push({ label: 'View details', href: `/${resource.key}/${row.id}` });
  if (options.includeView && canEditRow(resource, row))
    items.push({ label: 'Edit', icon: <Pencil />, href: `/${resource.key}/${row.id}/edit` });
  const custom = ((resource.actions ?? []) as Action[]).filter(
    (a) => (!a.visible || a.visible(row, ctx)) && !(options.excludePrimary && a.primary),
  );
  custom.forEach((action, index) => {
    const Icon = action.icon;
    items.push({
      label: action.label,
      icon: Icon ? <Icon /> : undefined,
      onSelect: () => trigger(action, [row]),
      danger: action.tone === 'danger',
      separatorBefore: index === 0 && items.length > 0,
    });
  });
  const builtins = builtinActions(resource, options.onDeleted).filter(
    (a) => !a.visible || a.visible(row, ctx),
  );
  builtins.forEach((action, index) => {
    const Icon = action.icon;
    const blocked = action.id === '__delete' ? deleteBlocker(resource, row, ctx) : null;
    const explain: Action = {
      id: '__blocked',
      label: action.label,
      run: (_rows, actx) =>
        actx.toast({
          title: `Can’t delete ${noun(resource, 1)}`,
          description: blocked ?? '',
          tone: 'error',
        }),
    };
    items.push({
      label: action.label,
      icon: Icon ? <Icon /> : undefined,
      onSelect: () => trigger(blocked ? explain : action, [row]),
      danger: action.tone === 'danger' && !blocked,
      hint: blocked ? 'Not allowed' : undefined,
      separatorBefore: index === 0 && items.length > 0,
    });
  });
  return items;
}
