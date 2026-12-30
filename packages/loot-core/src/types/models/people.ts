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
  /** Families only: ids of the current members. */
  memberIds?: string[];
};
