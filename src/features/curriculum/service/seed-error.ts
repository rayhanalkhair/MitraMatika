// Raised for content the developer must resolve (an activated version that differs from the file,
// activating an archived version, saved data that would be left behind). The message is
// Indonesian and shown by the CLI as is.
export class SeedConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedConflictError";
  }
}
