import type { AuthorRow } from "../entities/identity";

export interface PublicAuthorLinkDto {
  slug: string;
  displayName: string;
}

export interface PublicAuthorDto extends PublicAuthorLinkDto {
  bioMarkdown: string;
  allowRobotsIndex: boolean;
  askboxEnabled: boolean;
  askboxAllowAnonymous: boolean;
}

export function toPublicAuthorLinkDto(author: AuthorRow): PublicAuthorLinkDto {
  return { slug: author.slug, displayName: author.display_name };
}

export function toPublicAuthorDto(author: AuthorRow): PublicAuthorDto {
  return {
    slug: author.slug,
    displayName: author.display_name,
    bioMarkdown: author.bio_markdown,
    allowRobotsIndex: author.allow_robots_index === 1,
    askboxEnabled: author.askbox_enabled === 1,
    askboxAllowAnonymous: author.askbox_enabled === 1 && author.askbox_allow_anonymous === 1,
  };
}

/** Grouping must be permitted by both pen names; unclaimed pen names are never grouped. */
export function toPublicRelatedAuthorsDto(
  author: AuthorRow,
  candidates: readonly AuthorRow[],
): PublicAuthorLinkDto[] {
  if (author.claimed_by_user_id === null) return [];
  return candidates
    .filter(
      (candidate) =>
        candidate.id !== author.id && candidate.claimed_by_user_id === author.claimed_by_user_id,
    )
    .map(toPublicAuthorLinkDto);
}
