import type {
  AuctionState,
  Donation,
  DonationStats,
  QueueItem,
  WidgetManifest,
  WidgetPublicState,
} from '@obs-widgets/core';

export type WidgetSummary = {
  id: string;
  type: string;
  name: string;
  enabled: boolean;
  publicToken: string;
  url: string;
  createdAt: string;
  updatedAt: string;
  state: WidgetPublicState | null;
};

export type WidgetDetail = WidgetSummary & {
  manifest: WidgetManifest;
  config: Record<string, unknown>;
};

export type Me = {
  id: string;
  displayName: string;
  role: string;
  plan: string;
  mode: string;
  baseUrl: string;
};

export type DonationsResponse = { items: Donation[]; total: number };

export type SystemEvent = {
  id: string;
  widgetId: string;
  widgetName: string;
  type: string;
  payload: { message?: string; action?: string };
  createdAt: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { ...((init?.headers as Record<string, string> | undefined) ?? {}) };
  if (init?.body !== undefined && !headers['content-type']) {
    headers['content-type'] = 'application/json';
  }
  const response = await fetch(url, { ...init, headers });
  const data = (await response.json().catch(() => null)) as
    | { error?: { message?: string } }
    | T
    | null;
  if (!response.ok) {
    const message =
      (data as { error?: { message?: string } } | null)?.error?.message ?? `Ошибка ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const api = {
  me: () => request<Me>('/api/me'),
  catalog: () => request<WidgetManifest[]>('/api/catalog'),
  widgets: () => request<WidgetSummary[]>('/api/widgets'),
  createWidget: (type: string, name?: string) =>
    request<WidgetSummary>('/api/widgets', {
      method: 'POST',
      body: JSON.stringify({ type, name }),
    }),
  widget: (id: string) => request<WidgetDetail>(`/api/widgets/${id}`),
  updateWidget: (id: string, patch: Record<string, unknown>) =>
    request<WidgetSummary>(`/api/widgets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteWidget: (id: string) =>
    request<{ ok: boolean }>(`/api/widgets/${id}`, { method: 'DELETE' }),
  rotateToken: (id: string) =>
    request<WidgetSummary>(`/api/widgets/${id}/rotate-token`, {
      method: 'POST',
      body: '{}',
    }),
  action: (id: string, action: string, payload: Record<string, unknown> = {}) =>
    request<{ ok: boolean; state?: WidgetPublicState; error?: { message: string } }>(
      `/api/widgets/${id}/actions/${action}`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  donations: (id: string, params: URLSearchParams) =>
    request<DonationsResponse>(`/api/widgets/${id}/donations?${params.toString()}`),
  replay: (id: string, donationId: string) =>
    request<{ ok: boolean }>(`/api/widgets/${id}/donations/${donationId}/replay`, {
      method: 'POST',
      body: '{}',
    }),
  historyDonations: (params: URLSearchParams) =>
    request<DonationsResponse>(`/api/history/donations?${params.toString()}`),
  historySystem: (limit = 100) =>
    request<SystemEvent[]>(`/api/history/system?limit=${limit}`),
  historyStats: (params: URLSearchParams) =>
    request<DonationStats>(`/api/history/stats?${params.toString()}`),
  queue: (id: string) => request<{ items: QueueItem[] }>(`/api/widgets/${id}/queue`),
  deleteQueueItem: (id: string, itemId: string) =>
    request<{ ok: boolean }>(`/api/widgets/${id}/queue/${itemId}`, { method: 'DELETE' }),
  auction: () => request<AuctionState>('/api/auction'),
  setAuctionActive: (active: boolean) =>
    request<AuctionState>('/api/auction', {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  createAuctionLot: (title: string, description = '') =>
    request<AuctionState>('/api/auction/lots', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }),
  updateAuctionLot: (
    id: string,
    patch: { title?: string; description?: string; status?: 'active' | 'closed' },
  ) =>
    request<AuctionState>(`/api/auction/lots/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteAuctionLot: (id: string) =>
    request<AuctionState>(`/api/auction/lots/${id}`, { method: 'DELETE' }),
  assignAuctionDonation: (lotId: string, donationId: string) =>
    request<AuctionState>(`/api/auction/lots/${lotId}/donations`, {
      method: 'POST',
      body: JSON.stringify({ donationId }),
    }),
  removeAuctionContribution: (lotId: string, donationId: string) =>
    request<AuctionState>(`/api/auction/lots/${lotId}/donations/${donationId}`, {
      method: 'DELETE',
    }),
};
