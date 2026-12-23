const icon = (body: string): string => `<svg class="mi" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const MUTATION_ICONS: Record<string, string> = {
  "thick-echoes": icon('<circle cx="24" cy="24" r="8"/><circle cx="24" cy="24" r="14"/><circle cx="24" cy="24" r="20" stroke-dasharray="4 6"/>'),
  overclock: icon('<path d="M8 12l12 12L8 36M20 12l12 12-12 12M32 12l12 12-12 12"/>'),
  resonance: icon('<path d="M4 24h38M34 16l8 8-8 8"/><circle cx="16" cy="24" r="7"/><circle cx="27" cy="24" r="4"/>'),
  "long-loop": icon('<path d="M42 24a18 18 0 1 1-6-13.4"/><path d="M42 5v9h-9M24 14v10l7 5"/>'),
  volatile: icon('<circle cx="24" cy="24" r="6"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8M10 10l6 6M32 32l6 6M38 10l-6 6M16 32l-6 6"/>'),
  quickstep: icon('<path d="M4 16h14M8 24h16M4 32h14"/><path d="M28 12l14 12-14 12"/>'),
  chorus: icon('<path d="M6 30V18M15 36V12M24 42V6M33 36V12M42 30V18"/>'),
  "wide-plates": icon('<ellipse cx="24" cy="24" rx="9" ry="6"/><ellipse cx="24" cy="24" rx="20" ry="14" stroke-dasharray="5 5"/><path d="M2 24h5M41 24h5"/>'),
};
