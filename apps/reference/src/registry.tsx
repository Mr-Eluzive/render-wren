import { Suspense, useState, type ReactNode } from "react";
import { SaveButton, SightingDialog, SpeciesInput, StatusPanel } from "./components";
import { SpeciesCard } from "./SpeciesCard";

type PreviewOptions = {
  embedded: boolean;
  waitForPlay: boolean;
  onOpened: () => void;
};

function group<Key extends string, Variant extends string>(
  key: Key,
  title: string,
  labels: Record<Variant, string>,
  render: (variant: Variant, options: PreviewOptions) => ReactNode,
) {
  const variants = (Object.keys(labels) as Variant[]).map((variant, index) => ({
    id: `${key}--${variant}` as const,
    number: index + 1,
    label: labels[variant],
    render: (options: PreviewOptions) => render(variant, options),
  }));
  return { key, title, variants };
}

export const groups = [
  group("card", "Species card", {
    illustrated: "Illustrated",
    compact: "Compact",
    "long-name": "Long name",
    "missing-illustration": "Missing illustration",
  }, (variant) => <SpeciesCard variant={variant} />),
  group("button", "Button", {
    primary: "Primary",
    secondary: "Secondary",
    disabled: "Disabled",
    "icon-only": "Icon only",
  }, (variant) => <SaveButton variant={variant} />),
  group("input", "Text input", {
    empty: "Empty",
    filled: "Filled",
    invalid: "Invalid",
    "read-only": "Read only",
  }, (variant) => <SpeciesInput variant={variant} />),
  group("dialog", "Dialog", {
    closed: "Closed",
    open: "Open",
    incomplete: "Incomplete",
    populated: "Populated",
  }, (variant, options) => <SightingDialog variant={variant} {...options} />),
  group("status", "Status panel", {
    loading: "Loading",
    ready: "Ready",
    empty: "Empty",
    error: "Error",
  }, (variant) => <StatusPanel variant={variant} />),
] as const;

export type Group = (typeof groups)[number];
export type CaseId = Group["variants"][number]["id"];

export function findCase(id: string) {
  for (const group of groups) {
    const variant = group.variants.find((item) => item.id === id);
    if (variant) return { group, variant };
  }
}

type CaseProps = { id: CaseId; embedded?: boolean; waitForPlay?: boolean };

function Case({ id, embedded = false, waitForPlay = false }: CaseProps) {
  const { group, variant } = findCase(id)!;
  const [settled, setSettled] = useState(!waitForPlay);
  const Wrapper = embedded ? "div" : "main";
  return (
    <Wrapper className="specimen" data-case={settled ? id : undefined}>
      {!embedded && <h1 className="sr-only">{group.title}: {variant.label}</h1>}
      {variant.render({ embedded, waitForPlay, onOpened: () => setSettled(true) })}
    </Wrapper>
  );
}

export function Preview(props: CaseProps) {
  return (
    <Suspense fallback={null}>
      <Case key={props.id} {...props} />
    </Suspense>
  );
}
