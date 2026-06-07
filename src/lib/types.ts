// src/lib/types.ts
//
// Transport-agnostic data types shared by both the Worker and stdio entry
// points. Worker-only bindings live in env.ts so this file stays free of
// Workers-runtime globals.

export interface BitbucketTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix timestamp ms
}

export interface UserConfig {
  workspaces: string[];
}

export interface BitbucketWorkspace {
  slug: string;
  name: string;
  uuid: string;
  isPrivate: boolean;
}

export interface BitbucketRepository {
  slug: string;
  name: string;
  fullName: string;
  description: string;
  language: string;
  defaultBranch: string;
  isPrivate: boolean;
  updatedOn: string;
}

export interface BitbucketBranch {
  name: string;
  target: {
    hash: string;
    date: string;
    message: string;
    author: string;
  };
}

export interface BitbucketTag {
  name: string;
  target: {
    hash: string;
    date: string;
    message: string;
  };
}

export interface BitbucketTreeEntry {
  type: "commit_directory" | "commit_file";
  path: string;
  size?: number;
  commit?: {
    hash: string;
  };
}

export interface BitbucketPullRequest {
  id: number;
  title: string;
  description: string;
  state: "OPEN" | "MERGED" | "DECLINED" | "SUPERSEDED";
  author: string;
  sourceBranch: string;
  destBranch: string;
  createdOn: string;
  updatedOn: string;
  reviewers: string[];
  commentCount: number;
}

export interface BitbucketPRComment {
  id: number;
  author: string;
  content: string;
  createdOn: string;
  inline?: {
    path: string;
    from?: number;
    to?: number;
  };
}

export interface BitbucketSearchResult {
  file: string;
  lines: Array<{
    line: number;
    text: string;
  }>;
}

export interface PaginatedResponse<T> {
  values: T[];
  page: number;
  size: number;
  next?: string;
}
