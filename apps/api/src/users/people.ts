import type { Person } from '@myli/shared';
import { inArray } from 'drizzle-orm';
import { avatarColumn } from '../account/avatar.ts';
import type { Db } from '../db/database.ts';
import { user } from '../db/schema.ts';

/**
 * The users with these IDs, looked up at once, each as the API names anyone (`Person`): their name
 * and profile photo. For lists, which name someone beside each of their items.
 */
export function peopleById(db: Db, ids: readonly string[]): (id: string) => Person {
  const rows =
    ids.length === 0
      ? []
      : db
          .select({ id: user.id, name: user.name, avatar: avatarColumn(user.id) })
          .from(user)
          .where(inArray(user.id, [...new Set(ids)]))
          .all();
  const people = new Map(rows.map((row) => [row.id, row]));
  return (id) => {
    const person = people.get(id);
    // Every reference to a user is a foreign key, and users are never deleted.
    if (!person) throw new Error(`no user has the ID ${id}`);
    return person;
  };
}
