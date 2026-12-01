/** Visual counterpart to required / aria-required on the field control. */
export function RequiredMark() {
  return <span aria-hidden="true" className="text-destructive">*</span>;
}
