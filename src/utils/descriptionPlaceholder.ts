// The comment box's hint. An anonymous employee survey must not suggest naming
// a staff member, so it gets the plain text only.
export const descriptionPlaceholder = (isEmployee: boolean): string =>
  isEmployee
    ? "Tell us more (optional)"
    : "Tell us more (optional). You can name a staff member who helped you.";
