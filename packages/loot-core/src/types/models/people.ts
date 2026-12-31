// fork: people-tags (fork-only file)
export type PersonEntity = {
  id: string;
  kind: 'person' | 'family';
  /** Without the `@`, in the casing entered. */
  handle: string;
  firstName?: string | null;
  /** A person's last name, or a family's family name. */
  lastName?: string | null;
  /** True when the user overrode the generated handle. */
  handleCustom?: boolean;
  color?: string | null;
  description?: string | null;
  hidden?: boolean;
  /**
   * True for a handle found in existing notes that the user still has to
   * resolve, by saying whether it's a person or a family. False otherwise,
   * which includes every row the user creates.
   */
  legacy?: boolean;
  /** Families only: ids of the current members. */
  memberIds?: string[];
};

/** Which people or families a custom report shows, like `CustomReportTagScope`. */
export type CustomReportPeopleScope =
  | { mode: 'all' }
  | { mode: 'selected'; personIds: string[] };
