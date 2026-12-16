import { describe, expect, it } from "vitest";

import { duplicateSlugs, sortPosts, validateCategories } from "./categories";

import type { PostCategory } from "#lib/constants/content.js";
import type { Post } from "#lib/types/post.js";

function makeCategory(id: string): PostCategory {
  return {
    id,
    label: () => id,
  };
}

function makePost(overrides: Partial<Post> & Pick<Post, "category" | "slug">): Post {
  return {
    category: overrides.category,
    slug: overrides.slug,
    title: overrides.title ?? overrides.slug,
    order: overrides.order,
    date: overrides.date,
    firstSentence: overrides.firstSentence ?? "",
    url: overrides.url ?? `/${overrides.category}/${overrides.slug}`,
  };
}

describe("validateCategories", () => {
  it("接受合法注册表", () => {
    expect(validateCategories([makeCategory("blog"), makeCategory("notes")], ["bms"], [])).toEqual(
      []
    );
  });

  it("报告重复 id", () => {
    const issues = validateCategories([makeCategory("blog"), makeCategory("blog")], [], []);
    expect(issues).toContain("分类 id 重复：blog");
  });

  it("报告非法 id 格式", () => {
    const issues = validateCategories([makeCategory("Blog")], [], []);
    expect(issues).toContain("分类 id 必须是 kebab-case：Blog");
  });

  it("报告占用保留顶层路径", () => {
    const issues = validateCategories([makeCategory("bms")], ["bms"], []);
    expect(issues).toContain("分类 id 占用了保留顶层路径：bms");
  });

  it("报告占用内容中心保留 id 或地址", () => {
    const issues = validateCategories(
      [makeCategory("all"), makeCategory("posts")],
      [],
      ["all", "posts"]
    );
    expect(issues).toContain("分类 id 占用了内容中心的保留 id 或地址：all");
    expect(issues).toContain("分类 id 占用了内容中心的保留 id 或地址：posts");
  });
});

describe("duplicateSlugs", () => {
  it("同一分类内同名 slug 视为重复", () => {
    expect(
      duplicateSlugs([
        makePost({ category: "blog", slug: "same" }),
        makePost({ category: "blog", slug: "same" }),
      ])
    ).toEqual(["blog/same"]);
  });

  it("不同分类的同名 slug 合法", () => {
    expect(
      duplicateSlugs([
        makePost({ category: "blog", slug: "same" }),
        makePost({ category: "notes", slug: "same" }),
      ])
    ).toEqual([]);
  });
});

describe("sortPosts", () => {
  it("order 优先，其余按日期降序，缺日期排后", () => {
    const posts = [
      makePost({ category: "blog", slug: "order-2", order: 2 }),
      makePost({ category: "blog", slug: "order-1", order: 1 }),
      makePost({ category: "blog", slug: "date-old", date: "2026-01-01" }),
      makePost({ category: "blog", slug: "date-new", date: "2026-02-01" }),
      makePost({ category: "blog", slug: "no-date" }),
    ];

    expect(sortPosts(posts).map((post) => post.slug)).toEqual([
      "order-1",
      "order-2",
      "date-new",
      "date-old",
      "no-date",
    ]);
  });

  it("不修改输入数组", () => {
    const posts = [
      makePost({ category: "blog", slug: "a", order: 2 }),
      makePost({ category: "blog", slug: "b", order: 1 }),
    ];

    sortPosts(posts);
    expect(posts.map((post) => post.slug)).toEqual(["a", "b"]);
  });
});
