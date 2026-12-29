"use client";

import { useEffect, useRef } from "react";
import { Bell, CircleCheck, CircleDashed, Folder as FolderIcon, Layers, Link, ListChecks, NotebookText, Search, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ColorPicker, colorName, PaintedIcon, Swatch } from "@/components/vault/colors";
import { isBusy, isTyping } from "@/components/vault/shortcuts";
import { useVault } from "@/components/vault/vault-provider";
import { cn } from "@/lib/utils";
import { categoriesIn, hasFilters, NO_FILTERS, sortedFolders, type Category, type Folder, type SearchFilters, type VaultData } from "@/lib/vault/model";

const KINDS = [
  ["text", "Notes", NotebookText],
  ["list", "Checklists", ListChecks],
  ["task", "Tasks", CircleCheck],
] as const;
const PARTS = [
  ["link", "A link", Link],
  ["reminder", "A reminder", Bell],
] as const;

const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

type FilterProps = { filters: SearchFilters; onFilters: (filters: SearchFilters) => void };

export function SearchField({ value, onChange, filters, onFilters }: FilterProps & { value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    input.current?.blur();
  };

  // Ctrl+K (or Cmd+K) from anywhere, and "/" when nobody is typing
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const withCtrl = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event);
      if (!withCtrl && !slash) return;
      event.preventDefault();
      if (isBusy()) return;
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div data-slide className="min-w-0 flex-1 md:mr-1">
      <div className="group/search relative md:max-w-xl">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && clear()}
          placeholder="Search"
          aria-label="Search notes and tasks"
          autoComplete="off"
          enterKeyHint="search"
          className={cn(
            "h-10 w-full rounded-lg border border-input bg-card pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm",
            value ? "pr-19" : "pr-11",
          )}
        />
        <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
          {value ? (
            <Button variant="ghost" size="icon-sm" onClick={clear} aria-label="Clear the search" title="Clear the search" className="text-muted-foreground">
              <X />
            </Button>
          ) : (
            <kbd className="pointer-events-none mr-1 rounded border px-1.5 py-0.5 font-sans text-xs text-muted-foreground group-focus-within/search:hidden max-md:hidden">
              {isMac() ? "⌘ K" : "Ctrl K"}
            </kbd>
          )}
          <FilterMenu filters={filters} onFilters={onFilters} />
        </div>
      </div>
    </div>
  );
}

function FilterMenu({ filters, onFilters }: FilterProps) {
  const { data } = useVault();
  const active = hasFilters(filters);
  const set = (part: Partial<SearchFilters>) => onFilters({ ...filters, ...part });
  const place = placeOf(data, filters.place);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={active ? "Filters, some are on" : "Filters"}
            title="Filters"
            className={cn("aria-expanded:bg-muted", active ? "bg-brand/15 text-brand hover:bg-brand/25 hover:text-brand dark:text-[#b9b2ff] dark:hover:text-[#b9b2ff]" : "text-muted-foreground")}
          />
        }
      >
        <SlidersHorizontal />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="grid w-80 max-w-[calc(100vw-2rem)] gap-4 p-4">
        <Group label="Show">
          {KINDS.map(([kind, label, icon]) => (
            <Toggle key={kind} icon={icon} on={filters.kind === kind} onClick={() => set({ kind: filters.kind === kind ? null : kind })}>
              {label}
            </Toggle>
          ))}
        </Group>
        <Group label="With">
          {PARTS.map(([part, label, icon]) => (
            <Toggle key={part} icon={icon} on={filters[part]} onClick={() => set({ [part]: !filters[part] })}>
              {label}
            </Toggle>
          ))}
        </Group>
        {/* Tasks have no color and other categories. */}
        <div className={cn("grid gap-4", filters.kind === "task" && "hidden")}>
          <div className="grid gap-2">
            <p className="text-xs text-muted-foreground">Color</p>
            <ColorPicker value={filters.color} onChange={(color) => set({ color: filters.color === color ? null : color })} />
          </div>
          {data.folders.length + data.categories.length > 0 && (
            <div className="grid gap-2">
              <p className="text-xs text-muted-foreground">Folder or category</p>
              <Select value={filters.place ?? ""} onValueChange={(next) => set({ place: next || null })}>
                <SelectTrigger aria-label="Folder or category" className="h-9! w-full">
                  <span className="flex min-w-0 items-center gap-2">
                    {place && <PlaceIcon place={place} />}
                    <span className="truncate">{place?.name ?? "Any"}</span>
                  </span>
                </SelectTrigger>
                <SelectContent align="start" className="max-h-72 p-1">
                  <SelectItem value="">Any</SelectItem>
                  {sortedFolders(data).flatMap((folder) => [folder, ...categoriesIn(data, folder.id)].map((item) => <PlaceItem key={item.id} place={item} />))}
                  {categoriesIn(data, null).map((category) => (
                    <PlaceItem key={category.id} place={category} />
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const placeOf = (data: VaultData, id: string | null) => (id ? [...data.folders, ...data.categories].find((place) => place.id === id) : undefined);

const PlaceIcon = ({ place }: { place: Folder | Category }) => (
  <PaintedIcon icon={place.type === "folder" ? FolderIcon : Layers} color={place.color} className="size-4" />
);

const PlaceItem = ({ place }: { place: Folder | Category }) => (
  <SelectItem value={place.id} className={cn(place.type === "category" && place.folderId && "pl-6")}>
    <PlaceIcon place={place} /> <span className="max-w-48 truncate">{place.name}</span>
  </SelectItem>
);

const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div role="group" aria-label={label} className="grid gap-2">
    <p className="text-xs text-muted-foreground">{label}</p>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

function Toggle({ icon: Icon, on, onClick, children }: { icon: LucideIcon; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-brand/50 aria-pressed:bg-brand/15"
    >
      <Icon className="size-3.5" /> {children}
    </button>
  );
}

/** What is filtered on, above the results. A click takes one away. */
export function FilterChips({ filters, onFilters }: FilterProps) {
  const { data } = useVault();
  if (!hasFilters(filters)) return null;
  const kind = KINDS.find(([name]) => name === filters.kind);
  const place = placeOf(data, filters.place);
  const chip = (label: string, icon: React.ReactNode, off: Partial<SearchFilters>) => (
    <button
      type="button"
      onClick={() => onFilters({ ...filters, ...off })}
      aria-label={`Remove the filter ${label}`}
      className="flex h-8 max-w-56 items-center gap-1.5 rounded-full border bg-card pr-2 pl-3 text-[13px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {icon}
      <span className="truncate">{label}</span>
      <X className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {kind && chip(kind[1], <IconOf icon={kind[2]} />, { kind: null })}
      {PARTS.map(([part, label, icon]) => filters[part] && <span key={part}>{chip(label, <IconOf icon={icon} />, { [part]: false })}</span>)}
      {filters.color &&
        chip(
          colorName(filters.color),
          filters.color === "none" ? <IconOf icon={CircleDashed} /> : <span className="w-4 shrink-0"><Swatch color={filters.color} look="dot" selected={false} /></span>,
          { color: null },
        )}
      {place && chip(place.name, <PlaceIcon place={place} />, { place: null })}
      <Button variant="ghost" onClick={() => onFilters(NO_FILTERS)} className="text-muted-foreground">
        Clear
      </Button>
    </div>
  );
}
const IconOf = ({ icon: Icon }: { icon: LucideIcon }) => <Icon className="size-3.5 shrink-0 text-muted-foreground" />;
