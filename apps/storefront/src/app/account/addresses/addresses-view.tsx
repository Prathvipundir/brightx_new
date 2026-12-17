'use client';

import { useCallback, useEffect, useState } from 'react';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { AccountHeading } from '@/components/account/account-shell';
import { AddressFields } from '@/app/checkout/checkout-view';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/interactive';
import {
  type AddressDraft,
  createAddress,
  deleteAddress,
  draftFrom,
  EMPTY_ADDRESS,
  listAddresses,
  setDefaultAddress,
  updateAddress,
  validateAddress,
} from '@/lib/api/account';
import { errorMessage } from '@/lib/api/http';
import { useShop } from '@/lib/store';
import type { Address } from '@/lib/types';

export function AddressesView() {
  const user = useShop((state) => state.user);
  const toast = useShop((state) => state.toast);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [editing, setEditing] = useState<{ id?: string; draft: AddressDraft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toDelete, setToDelete] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAddresses(await listAddresses());
    } catch (error) {
      toast({ title: 'Could not load your addresses', description: errorMessage(error), tone: 'error' });
      setAddresses([]);
    }
  }, [toast]);

  useEffect(() => {
    if (!user) return;
    listAddresses()
      .then(setAddresses)
      .catch((error: unknown) => {
        toast({ title: 'Could not load your addresses', description: errorMessage(error), tone: 'error' });
        setAddresses([]);
      });
  }, [user, toast]);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      await load();
      toast({ title: success, tone: 'success' });
      return true;
    } catch (error) {
      toast({ title: 'Something went wrong', description: errorMessage(error), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const next = validateAddress(editing.draft);
    setErrors(next);
    if (Object.keys(next).length) return;
    const ok = await run(
      () => (editing.id ? updateAddress(editing.id, editing.draft) : createAddress(editing.draft, !addresses?.length)),
      editing.id ? 'Address updated' : 'Address added',
    );
    if (ok) setEditing(null);
  }

  return (
    <div>
      <AccountHeading
        title="Addresses"
        description="Where we deliver your orders."
        action={
          addresses?.length ? (
            <Button
              size="sm"
              icon={<Plus className="size-4" />}
              onClick={() => {
                setErrors({});
                setEditing({ draft: { ...EMPTY_ADDRESS, name: user?.name ?? '' } });
              }}
            >
              Add address
            </Button>
          ) : undefined
        }
      />

      {addresses === null ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 rounded-[var(--radius-card)]" />
          <Skeleton className="h-44 rounded-[var(--radius-card)]" />
        </div>
      ) : addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin className="size-6" />}
          title="No saved addresses"
          description="Save an address for faster checkout."
          action={
            <Button onClick={() => setEditing({ draft: { ...EMPTY_ADDRESS, name: user?.name ?? '' } })}>Add an address</Button>
          }
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {addresses.map((address) => (
            <li key={address.id} className="bg-paper ring-line flex flex-col rounded-[var(--radius-card)] p-6 ring-1">
              <div className="flex items-center gap-2">
                <span className="bg-sand rounded-full px-2.5 py-0.5 text-[11px] tracking-wider uppercase">{address.label}</span>
                {address.isDefault && (
                  <span className="text-forest flex items-center gap-1 text-xs">
                    <Star className="size-3.5 fill-current" /> Default
                  </span>
                )}
              </div>
              <p className="mt-4 font-medium">{address.name}</p>
              <p className="text-muted mt-1 text-sm leading-6">
                {address.line1}
                {address.line2 ? `, ${address.line2}` : ''}
                <br />
                {address.city}, {address.state} {address.pincode}
                <br />
                {address.phone}
              </p>
              <div className="border-line mt-auto flex flex-wrap gap-4 border-t pt-4 text-sm">
                <button
                  type="button"
                  className="hover:text-forest flex items-center gap-1.5"
                  onClick={() => {
                    setErrors({});
                    setEditing({ id: address.id, draft: draftFrom(address) });
                  }}
                >
                  <Pencil className="size-3.5" /> Edit
                </button>
                {!address.isDefault && (
                  <button
                    type="button"
                    disabled={busy}
                    className="hover:text-forest flex items-center gap-1.5"
                    onClick={() => void run(() => setDefaultAddress(address.id), 'Default address updated')}
                  >
                    <Star className="size-3.5" /> Make default
                  </button>
                )}
                <button
                  type="button"
                  className="text-danger ml-auto flex items-center gap-1.5"
                  onClick={() => setToDelete(address)}
                >
                  <Trash2 className="size-3.5" /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={editing !== null}
        onClose={() => !busy && setEditing(null)}
        title={editing?.id ? 'Edit address' : 'Add an address'}
        className="sm:max-w-2xl"
      >
        {editing && (
          <form onSubmit={(event) => void save(event)} noValidate className="space-y-6">
            <AddressFields value={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} errors={errors} />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" disabled={busy} onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save address
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={toDelete !== null} onClose={() => !busy && setToDelete(null)} title="Delete this address?">
        <p className="text-muted text-sm">
          {toDelete?.name}, {toDelete?.line1}, {toDelete?.city}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => setToDelete(null)}>
            Keep it
          </Button>
          <Button
            loading={busy}
            onClick={() => {
              const target = toDelete;
              if (target) void run(() => deleteAddress(target.id), 'Address deleted').then(() => setToDelete(null));
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
