import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { coffeeAssistantConfig } from '../coffee-assistant/config.ts';
import { createMediaCheckHandler } from './handler.ts';
import { mediaInstructions, mediaSchema, parseMediaVerdict } from './media.ts';

const env = (name: string) => Deno.env.get(name);
const url = env('SUPABASE_URL')!, anon = env('SUPABASE_ANON_KEY')!;
const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const config = coffeeAssistantConfig(env);
const model = env('COFFEE_MEDIA_MODEL')?.trim() || env('COFFEE_LABEL_MODEL')?.trim() || config.model;
const tokens = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;

Deno.serve(createMediaCheckHandler({
  async user(token) {
    const member = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await member.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id, anonymous: !!data.user.is_anonymous };
  },
  async objectId(bucket, path, owner) {
    const { data, error } = await admin.rpc('media_object_identity', { p_bucket: bucket, p_path: path, p_owner: owner });
    return error || typeof data !== 'string' ? null : data;
  },
  async download(bucket, path) {
    const { data, error } = await admin.storage.from(bucket).download(path);
    return error || !data ? null : new Uint8Array(await data.arrayBuffer());
  },
  async recentChecks(owner) {
    const { count, error } = await admin.from('media_content_checks').select('id', { count: 'exact', head: true })
      .eq('owner_id', owner).gt('checked_at', new Date(Date.now() - 3600_000).toISOString());
    return error ? null : count ?? 0;
  },
  async record(row) {
    const { error } = await admin.rpc('record_media_content_check', {
      p_owner: row.owner, p_bucket: row.bucket, p_path: row.path, p_object_id: row.objectId, p_media_type: row.mediaType,
      p_allowed: row.verdict.allowed, p_category: row.verdict.category, p_reason: row.verdict.reason_en || row.verdict.reason_ar, p_frames: row.frames,
    });
    return !error;
  },
  async remove(bucket, paths) { await admin.storage.from(bucket).remove(paths); },
  async classify(images) {
    // Moderation is not a pilot feature: every member's upload is checked.
    if (!config.apiKey || !model || env('COFFEE_ASSISTANT_ENABLED') !== 'true') throw new Error('MEDIA_AI_DISABLED');
    const started = Date.now();
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json',
        ...(config.organizationId ? { 'OpenAI-Organization': config.organizationId } : {}), ...(config.projectId ? { 'OpenAI-Project': config.projectId } : {}) },
      body: JSON.stringify({
        model, store: false, max_output_tokens: 600,
        ...(config.reasoningEffort ? { reasoning: { effort: config.reasoningEffort } } : {}),
        instructions: mediaInstructions,
        input: [{ role: 'user', content: [
          { type: 'input_text', text: images.length > 1 ? `These are ${images.length} frames from one video. May it be published?` : 'May this photo be published?' },
          ...images.map(image_url => ({ type: 'input_image', image_url, detail: 'low' })),
        ] }],
        text: { format: { type: 'json_schema', name: 'coffee_media', strict: true, schema: mediaSchema } },
      }),
    });
    const data = response.ok ? await response.json() : null;
    // Cost record only: no image, user ID or reason text.
    await admin.from('coffee_assistant_api_usage').insert({
      request_id: crypto.randomUUID(), feature: 'media_check', operation: 'media_check', requested_model: model, model: typeof data?.model === 'string' ? data.model.slice(0, 200) : null,
      organization_id: config.organizationId ?? null, project_id: config.projectId ?? null,
      input_tokens: tokens(data?.usage?.input_tokens), output_tokens: tokens(data?.usage?.output_tokens), total_tokens: tokens(data?.usage?.total_tokens),
      outcome: response.ok && data?.status === 'completed' ? 'completed' : response.ok ? 'incomplete' : 'http_error', http_status: response.status, duration_ms: Date.now() - started,
    }).then(() => {}, () => {});
    if (!response.ok || data?.status !== 'completed') throw new Error('MEDIA_CHECK_FAILED');
    const parts = (data.output ?? []).flatMap((item: { type: string; content?: { type: string; text?: string }[] }) => item.type === 'message' ? item.content ?? [] : []);
    // A refusal by the model is a refusal to publish.
    if (parts.some((p: { type: string }) => p.type === 'refusal')) return parseMediaVerdict({ allowed: false, category: 'unsafe' });
    const text = parts.filter((p: { type: string }) => p.type === 'output_text').map((p: { text?: string }) => p.text ?? '').join('');
    return parseMediaVerdict(JSON.parse(text));
  },
}));
