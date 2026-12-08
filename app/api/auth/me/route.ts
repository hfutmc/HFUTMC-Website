import { NextRequest } from "next/server";
import { getDb, queryOne } from "@/lib/db";
import { ok, err } from "@/lib/response";
import { getAuthUser } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  const authUser = getAuthUser(req);
  if (!authUser) {
    return err("请先登录", 401);
  }

  const db = await getDb();

  const user = queryOne(db, "SELECT id, littleskin_id, role, created_at FROM users WHERE id = ? AND deleted_at IS NULL", [authUser.user_id]);
  if (!user) {
    return err("用户不存在", 404);
  }

  const profile = queryOne(db, "SELECT id, user_id, minecraft_username, qq_number, school, bio, tags, avatar_url FROM profiles WHERE user_id = ?", [authUser.user_id]);

  let tags: string[] = [];
  if (profile && profile.tags) {
    try {
      tags = JSON.parse(profile.tags);
    } catch {
      tags = [];
    }
  }

  return ok({
    user: { id: user.id, littleskin_id: user.littleskin_id, role: user.role, created_at: user.created_at },
    profile: profile
      ? {
          id: profile.id,
          user_id: profile.user_id,
          minecraft_username: profile.minecraft_username,
          qq_number: profile.qq_number,
          school: profile.school,
          bio: profile.bio,
          tags,
          avatar_url: profile.avatar_url,
        }
      : null,
  });
}
