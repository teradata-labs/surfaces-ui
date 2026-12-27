/** Whether a label already ends by saying it is required, in any case, with or without brackets: "Supplier (required)", "Plant - required". The mark is then not added a second time. */
export function statesRequired(label: string): boolean {
  return /\(?\brequired\)?[\s.:*]*$/i.test(label);
}
