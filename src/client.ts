const BASE = "https://api.bitbucket.org/2.0";

export class BitbucketClient {
  private readonly authHeader: string;
  private readonly defaultWorkspace: string | undefined;

  constructor(email: string, token: string, defaultWorkspace?: string) {
    const credentials = Buffer.from(`${email}:${token}`).toString("base64");
    this.authHeader = `Basic ${credentials}`;
    this.defaultWorkspace = defaultWorkspace;
  }

  workspace(explicit?: string): string {
    const ws = explicit ?? this.defaultWorkspace;
    if (!ws) {
      throw new Error(
        "Workspace not provided and BITBUCKET_WORKSPACE env var is not set."
      );
    }
    return ws;
  }

  async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = path.startsWith("http") ? path : `${BASE}${path}`;
    const init: RequestInit = {
      method,
      headers: {
        Authorization: this.authHeader,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    };
    const res = await fetch(url, init);
    const text = await res.text();
    if (!res.ok) {
      throw new Error(
        `Bitbucket API ${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 500)}`
      );
    }
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  /** Iterate every page of a paginated 2.0 endpoint and return all `values`. */
  async paginate<T = unknown>(path: string): Promise<T[]> {
    const all: T[] = [];
    let next: string | undefined = path;
    while (next) {
      const page: { values: T[]; next?: string } = await this.request("GET", next);
      if (page.values) all.push(...page.values);
      next = page.next;
    }
    return all;
  }
}

export interface PipelineVariable {
  uuid: string;
  key: string;
  value?: string;
  secured: boolean;
  type: string;
}

export interface DeploymentEnvironment {
  uuid: string;
  name: string;
  slug?: string;
  type?: string;
}

export interface PipelineRun {
  uuid: string;
  build_number: number;
  state: { name: string; result?: { name: string } };
  created_on: string;
  completed_on?: string;
  target?: {
    ref_name?: string;
    commit?: { hash?: string };
    selector?: { type?: string; pattern?: string };
  };
  trigger?: { name?: string };
  duration_in_seconds?: number;
}

export interface PipelineStep {
  uuid: string;
  name: string;
  state: { name: string; result?: { name: string } };
  duration_in_seconds?: number;
  started_on?: string;
  completed_on?: string;
}

export interface PullRequest {
  id: number;
  title: string;
  state: string;
  source: { branch: { name: string } };
  destination: { branch: { name: string } };
  links: { html: { href: string } };
  reviewers: Array<{ display_name?: string; username?: string; uuid?: string }>;
}
