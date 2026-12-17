'use client';

import {
  ArrowDown,
  ArrowUp,
  Award,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  Mail,
  Monitor,
  Plus,
  Quote,
  ShoppingBag,
  Smartphone,
  SquareStack,
  Trash2,
  Type,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input, SegmentedControl, Textarea } from '@/components/ui/controls';
import { Badge, EmptyState } from '@/components/ui/display';
import { ConfirmDialog, Drawer, Menu } from '@/components/ui/overlay';
import { errorMessage } from '@/lib/api/client';
import { useActionCtx } from '@/lib/resources/ctx';
import type { CmsPage, CmsSection, CmsSectionType } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Settings mirror what the storefront home page reads (apps/storefront/src/app/page.tsx).
 * `link` values are stored as { label, href }, `lines` as string[], `json` as parsed JSON.
 */
interface SettingDef {
  key: string;
  label: string;
  kind?: 'text' | 'textarea' | 'number' | 'link' | 'lines' | 'json';
  hint?: string;
}

const TOKENS_HINT = 'Tokens such as {returnWindowDays} are replaced with live store settings.';

const SECTION_TYPES: Record<
  CmsSectionType,
  {
    label: string;
    icon: typeof Type;
    description: string;
    settings: SettingDef[];
    defaults: Record<string, unknown>;
  }
> = {
  hero: {
    label: 'Hero',
    icon: ImageIcon,
    description: 'Headline, image and up to two buttons',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      { key: 'emphasis', label: 'Emphasised words', hint: 'Shown in italics after the title.' },
      { key: 'body', label: 'Text', kind: 'textarea' },
      { key: 'image', label: 'Image URL' },
      { key: 'imageAlt', label: 'Image description' },
      {
        key: 'productSlug',
        label: 'Featured product slug',
        hint: 'Optional. Shows a product card over the image.',
      },
      { key: 'primary', label: 'Primary button', kind: 'link' },
      { key: 'secondary', label: 'Secondary button', kind: 'link' },
    ],
    defaults: {
      eyebrow: 'BrightX Home Care',
      title: 'New headline',
      emphasis: '',
      body: '',
      image: '',
      imageAlt: '',
      primary: { label: 'Shop now', href: '/products' },
    },
  },
  categories: {
    label: 'Categories',
    icon: LayoutGrid,
    description: 'Every category that has products',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      { key: 'description', label: 'Description', kind: 'textarea' },
    ],
    defaults: { eyebrow: 'Shop by category', title: 'Care for every room', description: '' },
  },
  'product-rail': {
    label: 'Product rail',
    icon: ShoppingBag,
    description: 'A row of products, optionally filtered by tag',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      { key: 'description', label: 'Description', kind: 'textarea' },
      { key: 'tag', label: 'Product tag', hint: 'For example bestseller. Leave empty for all products.' },
      { key: 'limit', label: 'Number of products', kind: 'number' },
      { key: 'link', label: 'Link', kind: 'link' },
    ],
    defaults: {
      eyebrow: 'Bestsellers',
      title: 'Featured products',
      description: '',
      tag: 'bestseller',
      limit: 8,
      link: { label: 'Shop all products', href: '/products' },
    },
  },
  story: {
    label: 'Story',
    icon: Type,
    description: 'Image beside a few paragraphs',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      { key: 'paragraphs', label: 'Paragraphs', kind: 'lines', hint: 'Separate paragraphs with a blank line.' },
      { key: 'image', label: 'Image URL' },
      { key: 'imageAlt', label: 'Image description' },
      { key: 'primary', label: 'Button', kind: 'link' },
    ],
    defaults: { eyebrow: 'About BrightX', title: 'Our story', paragraphs: [], image: '', imageAlt: '' },
  },
  benefits: {
    label: 'Benefits',
    icon: Award,
    description: 'Up to four short reasons to buy',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      {
        key: 'items',
        label: 'Items',
        kind: 'json',
        hint: `JSON list of { icon, title, body }. Icons: flower, wallet, shield, rotate, truck, sparkles. ${TOKENS_HINT}`,
      },
    ],
    defaults: { eyebrow: 'Why BrightX', title: 'Everyday care you can count on', items: [] },
  },
  collections: {
    label: 'Collections',
    icon: SquareStack,
    description: 'Image tiles linking to curated lists',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      {
        key: 'items',
        label: 'Tiles',
        kind: 'json',
        hint: 'JSON list of { eyebrow, title, description, image, href }.',
      },
    ],
    defaults: { eyebrow: 'Collections', title: 'Cleaning, sorted', items: [] },
  },
  testimonials: {
    label: 'Testimonials',
    icon: Quote,
    description: 'Featured customer reviews. Hidden until a review is featured.',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
    ],
    defaults: { eyebrow: 'Reviews', title: 'What customers say' },
  },
  newsletter: {
    label: 'Newsletter sign-up',
    icon: Mail,
    description: 'Email capture form',
    settings: [
      { key: 'eyebrow', label: 'Eyebrow' },
      { key: 'title', label: 'Title' },
      { key: 'body', label: 'Text', kind: 'textarea' },
    ],
    defaults: { eyebrow: 'Stay in touch', title: 'Join the BrightX list', body: '' },
  },
};

type Draft = Record<string, string>;
interface LinkValue {
  label: string;
  href: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value : value == null ? '' : String(value));
const asLink = (value: unknown): LinkValue | null =>
  value && typeof value === 'object' && 'href' in value
    ? { label: text((value as LinkValue).label), href: text((value as LinkValue).href) }
    : null;
const asList = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** Flattens a section's settings into editable strings. */
function toDraft(section: CmsSection): Draft {
  const draft: Draft = {};
  for (const def of SECTION_TYPES[section.type].settings) {
    const value = section.settings[def.key];
    if (def.kind === 'link') {
      const link = asLink(value);
      draft[`${def.key}.label`] = link?.label ?? '';
      draft[`${def.key}.href`] = link?.href ?? '';
    } else if (def.kind === 'lines') {
      draft[def.key] = asList<string>(value).join('\n\n');
    } else if (def.kind === 'json') {
      draft[def.key] = JSON.stringify(value ?? [], null, 2);
    } else {
      draft[def.key] = text(value);
    }
  }
  return draft;
}

/** Turns edited strings back into settings. Throws with a readable message on bad JSON. */
function fromDraft(section: CmsSection, draft: Draft): Record<string, unknown> {
  const settings: Record<string, unknown> = { ...section.settings };
  for (const def of SECTION_TYPES[section.type].settings) {
    if (def.kind === 'link') {
      const label = (draft[`${def.key}.label`] ?? '').trim();
      const href = (draft[`${def.key}.href`] ?? '').trim();
      if (label && href) settings[def.key] = { label, href };
      else delete settings[def.key];
    } else if (def.kind === 'lines') {
      settings[def.key] = (draft[def.key] ?? '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
    } else if (def.kind === 'json') {
      try {
        const parsed: unknown = JSON.parse(draft[def.key] || '[]');
        if (!Array.isArray(parsed)) throw new Error('not a list');
        settings[def.key] = parsed;
      } catch {
        throw new Error(`${def.label} must be a JSON list, for example [{ "title": "…" }].`);
      }
    } else if (def.kind === 'number') {
      const n = Number(draft[def.key]);
      if (draft[def.key] && Number.isFinite(n)) settings[def.key] = n;
      else delete settings[def.key];
    } else {
      const value = (draft[def.key] ?? '').trim();
      if (value) settings[def.key] = value;
      else delete settings[def.key];
    }
  }
  return settings;
}

const summary = (section: CmsSection) =>
  text(section.settings.title) ||
  text(section.settings.body).slice(0, 60) ||
  SECTION_TYPES[section.type].description;

const newSectionId = (type: CmsSectionType, sections: CmsSection[]) => {
  let n = 1;
  while (sections.some((s) => s.id === `${type}-${n}`)) n++;
  return `${type}-${n}`;
};

/** Section-based page builder: reorder, add, edit, hide and preview sections. */
export function CmsBuilder({ page }: { page: CmsPage }) {
  const ctx = useActionCtx();
  const [editing, setEditing] = useState<CmsSection | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [deleting, setDeleting] = useState<CmsSection | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [busy, setBusy] = useState(false);

  const save = async (sections: CmsSection[], action: string) => {
    setBusy(true);
    try {
      await ctx.update('cms', page.id, { sections }, { action });
      return true;
    } catch (error) {
      ctx.toast({ title: 'Page not saved', description: errorMessage(error), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const open = (section: CmsSection) => {
    setEditing(section);
    setDraft(toDraft(section));
  };
  const move = (index: number, delta: number) => {
    const next = [...page.sections];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    void save(next, 'reorder');
  };
  const add = async (type: CmsSectionType) => {
    const section: CmsSection = {
      id: newSectionId(type, page.sections),
      type,
      visible: true,
      settings: structuredClone(SECTION_TYPES[type].defaults),
    };
    if (await save([...page.sections, section], 'add-section')) open(section);
  };
  const submit = async () => {
    if (!editing) return;
    let settings: Record<string, unknown>;
    try {
      settings = fromDraft(editing, draft);
    } catch (error) {
      ctx.toast({ title: 'Check the section', description: errorMessage(error), tone: 'error' });
      return;
    }
    const ok = await save(
      page.sections.map((s) => (s.id === editing.id ? { ...s, settings } : s)),
      'edit-section',
    );
    if (ok) {
      ctx.toast({ title: 'Section updated' });
      setEditing(null);
    }
  };
  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const addMenu = (
    <Menu
      align="start"
      width="w-72"
      trigger={(props) => (
        <Button {...props} size="sm" variant="primary" icon={<Plus />} disabled={busy}>
          Add section
        </Button>
      )}
      items={(Object.keys(SECTION_TYPES) as CmsSectionType[]).map((type) => {
        const Icon = SECTION_TYPES[type].icon;
        return {
          label: SECTION_TYPES[type].label,
          icon: <Icon />,
          hint: undefined,
          onSelect: () => void add(type),
        };
      })}
    />
  );

  return (
    <div className="grid gap-0 xl:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="border-border border-b p-4 xl:border-r xl:border-b-0">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-fg text-[13px] font-semibold">Sections</h3>
          {addMenu}
        </div>
        {page.sections.length === 0 ? (
          <EmptyState
            title="No sections yet"
            description="Add a hero, product rail or story to start building this page."
            className="py-8"
          />
        ) : (
          <ol className="space-y-2">
            {page.sections.map((section, index) => {
              const meta = SECTION_TYPES[section.type];
              if (!meta) return null;
              const Icon = meta.icon;
              return (
                <li
                  key={section.id}
                  className={cn(
                    'border-border bg-surface group flex items-center gap-2 rounded-lg border p-2 pl-3',
                    !section.visible && 'opacity-60',
                  )}
                >
                  <Icon className="text-fg-3 size-4 shrink-0" />
                  <button
                    type="button"
                    onClick={() => open(section)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="text-fg block text-[13px] font-medium">{meta.label}</span>
                    <span className="text-fg-3 block truncate text-xs">{summary(section)}</span>
                  </button>
                  <div className="flex items-center">
                    <IconButton
                      size="sm"
                      label="Move up"
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      size="sm"
                      label="Move down"
                      disabled={busy || index === page.sections.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown />
                    </IconButton>
                    <IconButton
                      size="sm"
                      label={section.visible ? 'Hide section' : 'Show section'}
                      disabled={busy}
                      onClick={() =>
                        void save(
                          page.sections.map((s) =>
                            s.id === section.id ? { ...s, visible: !s.visible } : s,
                          ),
                          'toggle-section',
                        )
                      }
                    >
                      {section.visible ? <Eye /> : <EyeOff />}
                    </IconButton>
                    <IconButton
                      size="sm"
                      label="Delete section"
                      disabled={busy}
                      onClick={() => setDeleting(section)}
                    >
                      <Trash2 />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <div className="bg-surface-2 min-w-0 p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-fg text-[13px] font-semibold">Preview</h3>
          <SegmentedControl
            size="sm"
            label="Preview device"
            value={device}
            onChange={setDevice}
            options={[
              { value: 'desktop', label: <Monitor className="size-4" aria-label="Desktop" /> },
              { value: 'mobile', label: <Smartphone className="size-4" aria-label="Mobile" /> },
            ]}
          />
        </div>
        <div
          className={cn(
            'bg-surface border-border shadow-card mx-auto overflow-hidden rounded-xl border transition-all',
            device === 'mobile' ? 'max-w-[375px]' : 'max-w-none',
          )}
        >
          <div className="border-border flex items-center justify-between border-b px-4 py-2.5">
            <span className="text-xs font-semibold text-[#1e4d3b]">BrightX</span>
            <span className="text-fg-3 text-[10px]">
              brightxstain.com/{page.slug === 'home' ? '' : page.slug}
            </span>
          </div>
          {page.sections.filter((s) => s.visible).length === 0 && (
            <p className="text-fg-3 px-6 py-16 text-center text-sm">
              Nothing visible on this page yet.
            </p>
          )}
          {page.sections
            .filter((s) => s.visible && SECTION_TYPES[s.type])
            .map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => open(section)}
                className="hover:ring-accent block w-full text-left ring-inset hover:ring-2"
                aria-label={`Edit ${SECTION_TYPES[section.type].label}`}
              >
                <SectionPreview section={section} mobile={device === 'mobile'} />
              </button>
            ))}
        </div>
        <p className="text-fg-3 mt-2 text-center text-[11px]">
          A simplified preview. Products, categories and reviews load live on the storefront.
        </p>
      </div>

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Edit ${SECTION_TYPES[editing.type].label.toLowerCase()}` : ''}
        description={editing ? SECTION_TYPES[editing.type].description : undefined}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={() => void submit()}>
              Save section
            </Button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4 p-5">
            {SECTION_TYPES[editing.type].settings.map((setting) =>
              setting.kind === 'link' ? (
                <fieldset key={setting.key} className="space-y-2">
                  <legend className="text-fg mb-1 text-[13px] font-medium">{setting.label}</legend>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      aria-label={`${setting.label} label`}
                      placeholder="Label"
                      value={draft[`${setting.key}.label`] ?? ''}
                      onChange={(e) => set(`${setting.key}.label`, e.target.value)}
                    />
                    <Input
                      aria-label={`${setting.label} link`}
                      placeholder="/products"
                      value={draft[`${setting.key}.href`] ?? ''}
                      onChange={(e) => set(`${setting.key}.href`, e.target.value)}
                    />
                  </div>
                  <p className="text-fg-3 text-xs">Leave both empty to hide this button.</p>
                </fieldset>
              ) : (
                <Field key={setting.key} label={setting.label} hint={setting.hint}>
                  {(id) =>
                    setting.kind === 'textarea' ||
                    setting.kind === 'lines' ||
                    setting.kind === 'json' ? (
                      <Textarea
                        id={id}
                        rows={setting.kind === 'json' ? 12 : setting.kind === 'lines' ? 8 : 3}
                        className={setting.kind === 'json' ? 'font-mono text-xs' : undefined}
                        value={draft[setting.key] ?? ''}
                        onChange={(e) => set(setting.key, e.target.value)}
                      />
                    ) : (
                      <Input
                        id={id}
                        type={setting.kind === 'number' ? 'number' : 'text'}
                        value={draft[setting.key] ?? ''}
                        onChange={(e) => set(setting.key, e.target.value)}
                      />
                    )
                  }
                </Field>
              ),
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this section?"
        description={deleting ? `“${summary(deleting)}” will be removed from the page.` : undefined}
        confirmLabel="Delete section"
        onConfirm={() =>
          deleting &&
          void save(
            page.sections.filter((s) => s.id !== deleting.id),
            'delete-section',
          )
        }
      />
    </div>
  );
}

function Picture({ src, className }: { src: string; className?: string }) {
  const isUrl = /^https?:\/\//.test(src);
  return (
    <div
      className={cn(
        'flex items-center justify-center bg-gradient-to-br from-[#dcebe3] to-[#9cc5b1] text-[10px] text-white/90',
        className,
      )}
      style={
        isUrl
          ? { backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : undefined
      }
    >
      {!isUrl && 'image'}
    </div>
  );
}

function Heading({ eyebrow, title, center }: { eyebrow: string; title: string; center?: boolean }) {
  return (
    <div className={cn(center && 'text-center')}>
      {eyebrow && (
        <p className="text-[10px] font-semibold tracking-widest text-[#1e4d3b] uppercase">
          {eyebrow}
        </p>
      )}
      <p className="text-fg mt-1 text-sm font-semibold">{title}</p>
    </div>
  );
}

const Pill = ({ children, solid }: { children: ReactNode; solid?: boolean }) => (
  <span
    className={cn(
      'inline-block rounded-full px-3 py-1 text-[10px] font-medium',
      solid ? 'bg-[#1e4d3b] text-white' : 'border border-[#1e4d3b] text-[#1e4d3b]',
    )}
  >
    {children}
  </span>
);

function Tiles({ count, mobile }: { count: number; mobile: boolean }) {
  return (
    <div className={cn('mt-3 grid gap-3', mobile ? 'grid-cols-2' : 'grid-cols-4')}>
      {Array.from({ length: Math.min(count, mobile ? 4 : 8) }, (_, i) => (
        <div key={i}>
          <div className="bg-surface-3 aspect-square rounded" />
          <div className="bg-surface-3 mt-1.5 h-2 w-3/4 rounded" />
          <div className="bg-surface-3 mt-1 h-2 w-1/3 rounded" />
        </div>
      ))}
    </div>
  );
}

function SectionPreview({ section, mobile }: { section: CmsSection; mobile: boolean }): ReactNode {
  const s = section.settings;
  const t = (key: string) => text(s[key]);
  switch (section.type) {
    case 'hero': {
      const primary = asLink(s.primary);
      const secondary = asLink(s.secondary);
      return (
        <div className={cn('grid items-center gap-4 bg-[#f8f6ef] p-5', !mobile && 'grid-cols-2')}>
          <div>
            <p className="text-[10px] font-semibold tracking-widest text-[#1e4d3b] uppercase">
              {t('eyebrow')}
            </p>
            <p className="text-fg mt-1 text-lg leading-tight font-semibold">
              {t('title')} <em className="font-normal text-[#1e4d3b]">{t('emphasis')}</em>
            </p>
            {t('body') && <p className="text-fg-2 mt-1.5 text-xs">{t('body')}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {primary && <Pill solid>{primary.label}</Pill>}
              {secondary && <Pill>{secondary.label}</Pill>}
            </div>
          </div>
          <Picture src={t('image')} className="aspect-[4/5] max-h-56 w-full rounded-lg" />
        </div>
      );
    }
    case 'categories':
      return (
        <div className="px-5 py-6">
          <Heading eyebrow={t('eyebrow')} title={t('title')} />
          {t('description') && <p className="text-fg-2 mt-1 text-xs">{t('description')}</p>}
          <div className={cn('mt-3 grid gap-2', mobile ? 'grid-cols-3' : 'grid-cols-6')}>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="bg-surface-3 aspect-square rounded-full" />
            ))}
          </div>
        </div>
      );
    case 'product-rail': {
      const link = asLink(s.link);
      return (
        <div className="px-5 py-6">
          <div className="flex items-end justify-between gap-2">
            <Heading eyebrow={t('eyebrow')} title={t('title')} />
            <div className="flex items-center gap-2">
              {t('tag') && <Badge>{t('tag')}</Badge>}
              {link && <span className="text-[10px] text-[#1e4d3b] underline">{link.label}</span>}
            </div>
          </div>
          <Tiles count={Number(s.limit) || 8} mobile={mobile} />
        </div>
      );
    }
    case 'story': {
      const primary = asLink(s.primary);
      return (
        <div className={cn('grid items-center gap-4 px-5 py-6', !mobile && 'grid-cols-2')}>
          <Picture src={t('image')} className="aspect-[4/5] max-h-56 w-full rounded-lg" />
          <div>
            <Heading eyebrow={t('eyebrow')} title={t('title')} />
            {asList<string>(s.paragraphs).map((p, i) => (
              <p key={i} className="text-fg-2 mt-1.5 text-xs leading-relaxed">
                {p}
              </p>
            ))}
            {primary && (
              <div className="mt-3">
                <Pill>{primary.label}</Pill>
              </div>
            )}
          </div>
        </div>
      );
    }
    case 'benefits': {
      const items = asList<{ title?: string; body?: string }>(s.items);
      return (
        <div className="bg-[#1e4d3b] px-5 py-6 text-center text-white">
          <p className="text-[10px] font-semibold tracking-widest text-[#9ad9bb] uppercase">
            {t('eyebrow')}
          </p>
          <p className="mt-1 text-sm font-semibold">{t('title')}</p>
          <div className={cn('mt-3 grid gap-2', mobile ? 'grid-cols-1' : 'grid-cols-4')}>
            {items.map((item, i) => (
              <div key={i} className="rounded bg-white/10 p-2 text-left">
                <p className="text-xs font-semibold">{text(item.title)}</p>
                <p className="mt-0.5 text-[10px] opacity-80">{text(item.body)}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'collections': {
      const items = asList<{ title?: string; image?: string }>(s.items);
      return (
        <div className="px-5 py-6">
          <Heading eyebrow={t('eyebrow')} title={t('title')} />
          <div className={cn('mt-3 grid gap-2', mobile ? 'grid-cols-2' : 'grid-cols-4')}>
            {items.map((item, i) => (
              <div key={i}>
                <Picture src={text(item.image)} className="aspect-[4/5] rounded" />
                <p className="text-fg mt-1 text-[11px] font-medium">{text(item.title)}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'testimonials':
      return (
        <div className="bg-[#eef4fa] px-5 py-6">
          <Heading eyebrow={t('eyebrow')} title={t('title')} center />
          <p className="text-fg-3 mt-2 text-center text-[11px]">
            Shows featured reviews. Hidden on the storefront while none are featured.
          </p>
        </div>
      );
    case 'newsletter':
      return (
        <div className="bg-surface-2 px-6 py-6 text-center">
          <Heading eyebrow={t('eyebrow')} title={t('title')} center />
          <p className="text-fg-2 mt-1 text-xs">{t('body')}</p>
          <div className="mx-auto mt-3 flex max-w-xs gap-2">
            <span className="border-border-strong bg-surface text-fg-3 flex-1 rounded border px-2 py-1.5 text-left text-[10px]">
              Email address
            </span>
            <span className="rounded bg-[#1e4d3b] px-3 py-1.5 text-[10px] text-white">Subscribe</span>
          </div>
        </div>
      );
    default:
      return null;
  }
}
