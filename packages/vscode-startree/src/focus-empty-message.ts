export function focusGraphEmptyMessage(centerId: string): string {
  return (
    `No focus graph for “${centerId}”. ` +
    'The center may be unknown, hidden by kind filters, or excluded by .cursorignore.'
  );
}