import fetch from "node-fetch";

import { getRequiredEnv } from "../utils/env.js";
import type {
    VectorAdapter,
    VectorDocument,
    VectorSearchResult
} from "./vectorTypes.js";

export class ChromaAdapter implements VectorAdapter {
  private baseUrl: string;
  private collection: string;
  private tenant: string;
  private database: string;
  private collectionId: string | null;

  constructor() {
    this.baseUrl = process.env.CHROMA_URL || "http://localhost:8000";
    this.collection = process.env.CHROMA_COLLECTION || "chatsf_docs";
    this.tenant = process.env.CHROMA_TENANT || "default_tenant";
    this.database = process.env.CHROMA_DATABASE || "default_database";
    this.collectionId = null;
  }

  async init(): Promise<void> {
    // Chroma server is external; we just validate env format.
    if (!this.baseUrl.startsWith("http")) {
      throw new Error("Invalid CHROMA_URL");
    }

    // Best-effort probe v2 heartbeat (do not throw if unreachable; caller may handle)
    try {
      await this.tryRequest([
        { method: "GET", url: `${this.baseUrl}/api/v2/heartbeat` },
        { method: "GET", url: `${this.baseUrl}/api/v2/healthcheck` },
        { method: "GET", url: `${this.baseUrl}/api/v1/heartbeat` }
      ]);
    } catch {
      // ignore
    }
  }

  private async tryRequest(
    candidates: Array<{ method: string; url: string; body?: any }>,
    debugLabel?: string
  ) {
    let lastErr: Error | null = null;
    for (const c of candidates) {
      try {
        const resp = await fetch(c.url, {
          method: c.method,
          headers: { "Content-Type": "application/json" },
          ...(c.body ? { body: JSON.stringify(c.body) } : {})
        });
        if (!resp.ok) {
          const raw = await resp.text().catch(() => "");
          lastErr = new Error(
            `Chroma error: ${resp.status} ${raw}`.slice(0, 800) +
              ` | ${c.method} ${c.url}` +
              (debugLabel ? ` | ${debugLabel}` : "")
          );
          continue;
        }
        const text = await resp.text();
        // Some endpoints return empty body
        try {
          return text ? JSON.parse(text) : {};
        } catch {
          return {};
        }
      } catch (e) {
        lastErr = e instanceof Error ? e : new Error("Chroma request failed");
      }
    }
    throw lastErr || new Error("Chroma request failed");
  }

  private v2CollectionBase(): string {
    // Chroma v2 tenant/database routing (NOTE: Chroma v2 expects collection UUID for most ops)
    if (!this.collectionId) {
      throw new Error("Chroma collectionId chưa sẵn sàng (chưa tạo hoặc chưa lấy được id).");
    }
    return `${this.baseUrl}/api/v2/tenants/${this.tenant}/databases/${this.database}/collections/${this.collectionId}`;
  }

  private v2CollectionsRoot(): string {
    return `${this.baseUrl}/api/v2/tenants/${this.tenant}/databases/${this.database}/collections`;
  }

  private parseCollectionIdFromList(data: any): string | null {
    const items: any[] =
      (Array.isArray(data) ? data : null) ||
      (Array.isArray(data?.collections) ? data.collections : null) ||
      (Array.isArray(data?.items) ? data.items : null) ||
      [];
    for (const c of items) {
      if (c?.name === this.collection && typeof c?.id === "string" && c.id) return c.id;
    }
    return null;
  }

  private parseCollectionIdFromCreate(data: any): string | null {
    if (typeof data?.id === "string" && data.id) return data.id;
    if (typeof data?.collection?.id === "string" && data.collection.id) return data.collection.id;
    return null;
  }

  private async ensureCollectionId(): Promise<void> {
    if (this.collectionId) return;

    // 1) Try list collections
    try {
      const listed = await this.tryRequest(
        [{ method: "GET", url: this.v2CollectionsRoot() }],
        "list_collections"
      );
      const id = this.parseCollectionIdFromList(listed);
      if (id) {
        this.collectionId = id;
        return;
      }
    } catch {
      // ignore
    }

    // 2) Try create collection
    try {
      const created = await this.tryRequest(
        [
        {
          method: "POST",
          url: this.v2CollectionsRoot(),
            // Chroma 1.4.1 yêu cầu metadata không được rỗng
            body: {
              name: this.collection,
              metadata: {
                project: "chatsf",
                createdBy: "backend"
              }
            }
        }
        ],
        "create_collection"
      );
      const id = this.parseCollectionIdFromCreate(created);
      if (id) {
        this.collectionId = id;
        return;
      }
      // Một số build không trả id trong response → list lại để lấy id
      const listed2 = await this.tryRequest(
        [{ method: "GET", url: this.v2CollectionsRoot() }],
        "list_collections_after_create"
      );
      const id2 = this.parseCollectionIdFromList(listed2);
      if (id2) this.collectionId = id2;
    } catch {
      // ignore; will fallback to name-based endpoints
    }
  }

  async addDocuments(docs: VectorDocument[]): Promise<void> {
    // Minimal REST calls; if your chroma differs, adapt endpoints accordingly.
    // This is intentionally lightweight.
    await this.ensureCollectionId();
    if (!this.collectionId) {
      throw new Error(
        `Không thể tạo/lấy collectionId cho collection "${this.collection}". ` +
          `Hãy kiểm tra endpoint create/list collections của Chroma v2.`
      );
    }
    const body = {
      ids: docs.map((d) => d.id),
      embeddings: docs.map((d) => d.embedding),
      documents: docs.map((d) => d.text),
      metadatas: docs.map((d) => d.metadata)
    };

    // Chroma 1.4.1: ưu tiên v2 + collectionId, KHÔNG fallback xuống v1 (v1 thường 405).
    await this.tryRequest(
      [{ method: "POST", url: `${this.v2CollectionBase()}/add`, body }],
      "add_documents"
    );
  }

  async search(queryEmbedding: number[], k: number): Promise<VectorSearchResult[]> {
    await this.ensureCollectionId();
    if (!this.collectionId) {
      throw new Error(
        `Không thể tạo/lấy collectionId cho collection "${this.collection}". ` +
          `Hãy kiểm tra endpoint create/list collections của Chroma v2.`
      );
    }
    const body = { query_embeddings: [queryEmbedding], n_results: k };

    const data = (await this.tryRequest(
      [{ method: "POST", url: `${this.v2CollectionBase()}/query`, body }],
      "search"
    )) as any;
    const ids: string[] = data?.ids?.[0] || [];
    const docs: string[] = data?.documents?.[0] || [];
    const metas: any[] = data?.metadatas?.[0] || [];
    const dists: number[] = data?.distances?.[0] || [];

    return ids.map((id, i) => ({
      id,
      score: typeof dists[i] === "number" ? 1 / (1 + dists[i]) : 0,
      text: docs[i] || "",
      metadata: metas[i] || {}
    }));
  }

  async clear(): Promise<void> {
    await this.ensureCollectionId();
    const body = { where: {} };
    await this.tryRequest([
      { method: "POST", url: `${this.v2CollectionBase()}/delete`, body },
      { method: "POST", url: `${this.baseUrl}/api/v2/collections/${this.collection}/delete`, body },
      { method: "POST", url: `${this.baseUrl}/api/v1/collections/${this.collection}/delete`, body }
    ]);
  }
}

export function getChromaConfig() {
  // Touch see env is present (optional). Keep for visibility.
  const collection = process.env.CHROMA_COLLECTION || "chatsf_docs";
  const url = process.env.CHROMA_URL || "http://localhost:8000";
  const _ = getRequiredEnv; // keep import used pattern-friendly
  const tenant = process.env.CHROMA_TENANT || "default_tenant";
  const database = process.env.CHROMA_DATABASE || "default_database";
  return { collection, url, tenant, database };
}

