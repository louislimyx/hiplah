import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { resolveChapterCover } from "@/lib/data/chapters";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import CopyProfileLink from "./CopyProfileLink";
import PublicProfileChapters from "./PublicProfileChapters";

type ProfileParams = {
  params: Promise<{ username: string }>;
};

export async function generateMetadata({ params }: ProfileParams): Promise<Metadata> {
  const { username: rawUsername } = await params;
  const username = rawUsername.trim().toLowerCase();
  const supabase = await createClient();
  const profile = await getPublicProfile(supabase, username);
  if (!profile) return { title: "Profile | hiplah" };

  const displayName = profile.display_name?.trim();
  return {
    title: `${displayName || `@${username}`} | hiplah`,
    description:
      profile.bio?.trim() || "A curated collection of photo chapters on hiplah.",
  };
}

export default async function PublicProfilePage({ params }: ProfileParams) {
  await connection();
  const { username: rawUsername } = await params;
  const username = rawUsername.trim().toLowerCase();
  const supabase = await createClient();
  const profile = await getPublicProfile(supabase, username);
  if (!profile) notFound();
  const profileUsername = profile.username;
  if (!profileUsername) notFound();

  const avatarUrl = profile.avatar_key
    ? await generateMediaUrl(profile.avatar_key)
    : null;
  const { data: chapterRows, error: chapterError } = await supabase
    .from("chapters")
    .select(
      "id, owner_id, title, subtitle, share_token, city, region, country, category, event_date, end_date, sort_order, created_at",
    )
    .eq("owner_id", profile.id)
    .eq("visibility", "profile")
    .is("parent_chapter_id", null)
    .order("event_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (chapterError) {
    throw new Error(`Unable to load profile chapters: ${chapterError.message}`);
  }

  const chapters = await Promise.all(
    (chapterRows ?? []).map(async (chapter) => {
      const [
        { data: subchapters, error: subchapterError },
        { data: directPhotos, error: photoError },
      ] = await Promise.all([
        supabase
          .from("chapters")
          .select("id, sort_order, created_at")
          .eq("parent_chapter_id", chapter.id)
          .order("sort_order", { ascending: true }),
        supabase
          .from("photos")
          .select(
            "id, chapter_id, thumb_key, display_key, src, is_cover, sort_order, created_at",
          )
          .eq("chapter_id", chapter.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
      ]);
      if (subchapterError || photoError) {
        throw new Error(
          `Unable to load profile chapter: ${subchapterError?.message ?? photoError?.message}`,
        );
      }

      let subchapterPhotos: typeof directPhotos = [];
      if ((subchapters ?? []).length > 0) {
        const { data, error } = await supabase
          .from("photos")
          .select(
            "id, chapter_id, thumb_key, display_key, src, is_cover, sort_order, created_at",
          )
          .in(
            "chapter_id",
            (subchapters ?? []).map((subchapter) => subchapter.id),
          )
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true });
        if (error) {
          throw new Error(`Unable to load profile photos: ${error.message}`);
        }
        subchapterPhotos = data ?? [];
      }

      const coverPhoto = resolveChapterCover(
        directPhotos ?? [],
        (subchapters ?? []).map((subchapter) => ({
          ...subchapter,
          photos: subchapterPhotos.filter(
            (photo) => photo.chapter_id === subchapter.id,
          ),
        })),
      );
      const coverUrl = coverPhoto?.thumb_key
        ? await generateMediaUrl(coverPhoto.thumb_key)
        : coverPhoto?.display_key
          ? await generateMediaUrl(coverPhoto.display_key)
          : coverPhoto?.src ?? null;

      return {
        ...chapter,
        coverUrl,
        photoCount: (directPhotos?.length ?? 0) + subchapterPhotos.length,
        subchapterCount: subchapters?.length ?? 0,
      };
    }),
  );

  const displayName = profile.display_name?.trim() || `@${profileUsername}`;
  return (
    <div className="public-profile-page">
      <header className="public-profile-bar">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <CopyProfileLink username={profileUsername} />
      </header>

      <main className="public-profile-main">
        <section className="public-profile-header">
          <div className="public-profile-avatar">
            {avatarUrl ? (
              <Image src={avatarUrl} alt="" width={72} height={72} unoptimized />
            ) : (
              <span>{displayName.replace(/^@/, "").charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div>
            <h1>{displayName}</h1>
            {profile.display_name?.trim() && (
              <p className="public-profile-handle">@{profileUsername}</p>
            )}
            {profile.bio?.trim() && <p className="public-profile-bio">{profile.bio}</p>}
          </div>
        </section>

        <section className="public-profile-bookshelf" aria-label="Published chapters">
          {chapters.length === 0 ? (
            <div className="public-profile-empty">
              No chapters published on this profile yet.
            </div>
          ) : (
            <PublicProfileChapters chapters={chapters} />
          )}
        </section>
      </main>

      <footer className="public-profile-footer">
        <Link href="/">Made with hiplah</Link>
        <nav aria-label="Profile footer">
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </footer>
    </div>
  );
}

async function getPublicProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  username: string,
) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_key")
    .eq("username", username)
    .maybeSingle();
  if (error) throw new Error(`Unable to load profile: ${error.message}`);
  return data?.username ? data : null;
}
