import React, { useState } from 'react';
import { Calendar, CheckCircle2, Download, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';

interface MarketingPack {
  tiktokConcepts: Array<{
    number: number;
    title: string;
    hook: string;
    scenes: string;
    voiceover: string;
    caption: string;
    hashtags: string;
    cta: string;
  }>;
  instagramReelsScripts: Array<{ title: string; hook: string; script: string; caption: string; cta: string }>;
  youtubeShortsScripts: Array<{ title: string; hook: string; script: string; cta: string }>;
  pinterestIdeas: Array<{ pinTitle: string; description: string; board: string }>;
}

export function MarketingStudioView() {
  const { products, campaigns, createCampaign, updateCampaign, showToast } = useWorkspace();
  const [selectedProductId, setSelectedProductId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<MarketingPack | null>(null);

  const targetProduct = products.find((p) => p.id === selectedProductId) || products[0];

  const handleGenerate = async () => {
    if (!targetProduct) {
      showToast('error', 'Add or load a product first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ pack: MarketingPack }>('/api/ai/marketing', {
        method: 'POST',
        body: JSON.stringify({
          productTitle: targetProduct.title,
          category: targetProduct.category,
          priceUsd: targetProduct.priceUsd,
          description: targetProduct.description || '',
          targetAudience: 'USA and European online shoppers (organic zero-budget growth)',
        }),
      });
      setPack(res.pack);

      // Save first 3 TikTok scripts + 1 Reel draft to calendar (pending approval)
      const today = new Date();
      for (let i = 0; i < Math.min(3, res.pack.tiktokConcepts.length); i++) {
        const c = res.pack.tiktokConcepts[i];
        const date = new Date(today.getTime() + (i + 1) * 86400_000).toISOString().slice(0, 10);
        await createCampaign({
          productId: targetProduct.id,
          productTitle: targetProduct.title,
          channel: 'tiktok',
          title: c.title,
          hook: c.hook,
          scriptBody: `Scenes: ${c.scenes}\n\nVoiceover: ${c.voiceover}`,
          caption: c.caption,
          hashtags: c.hashtags,
          cta: c.cta,
          scheduledDate: date,
          status: 'pending_approval',
        });
      }
      showToast('success', 'Generated 10 TikTok concepts, Reels, Shorts, and Pinterest drafts.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Marketing pack generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!pack || !targetProduct) return;
    const lines = [
      `# Marketing Pack — ${targetProduct.title}`,
      '',
      '## 10 TikTok Concepts & Scripts',
      ...pack.tiktokConcepts.map(
        (c) =>
          `### ${c.number}. ${c.title}\n- **Hook:** ${c.hook}\n- **Scenes:** ${c.scenes}\n- **Voiceover:** ${c.voiceover}\n- **Caption:** ${c.caption}\n- **Hashtags:** ${c.hashtags}\n- **CTA:** ${c.cta}\n`
      ),
      '## Instagram Reels Scripts',
      ...pack.instagramReelsScripts.map((r) => `### ${r.title}\n- **Hook:** ${r.hook}\n- **Script:** ${r.script}\n- **CTA:** ${r.cta}\n`),
      '## YouTube Shorts Scripts',
      ...pack.youtubeShortsScripts.map((y) => `### ${y.title}\n- **Hook:** ${y.hook}\n- **Script:** ${y.script}\n- **CTA:** ${y.cta}\n`),
      '## Pinterest Pin Ideas',
      ...pack.pinterestIdeas.map((p) => `### ${p.pinTitle} (${p.board})\n${p.description}\n`),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marketing-pack-${targetProduct.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Marketing Studio</h1>
          <p className="text-sm text-slate-500 mt-1">
            Zero-budget organic content generator · Owner approval required before any external publishing
          </p>
        </div>
        {pack && (
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="px-4 py-2 border border-slate-300 bg-white rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Markdown
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row gap-3">
        <select
          value={selectedProductId}
          onChange={(e) => setSelectedProductId(e.target.value)}
          className="flex-1 px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
        >
          {products.length === 0 ? (
            <option value="">No products available yet</option>
          ) : (
            products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (${p.priceUsd.toFixed(2)})
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || !targetProduct}
          className="px-5 py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          {loading ? 'Generating Pack…' : 'Generate 10 TikTok + Multi-Channel Pack'}
        </button>
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</div>
      )}

      {pack && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <h2 className="text-base font-semibold text-slate-900">10 TikTok Concepts & Video Scripts</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pack.tiktokConcepts.map((c) => (
              <div key={c.number} className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-sm font-semibold text-slate-900">
                  {c.number}. {c.title}
                </div>
                <div className="text-xs text-slate-700"><strong>Hook:</strong> {c.hook}</div>
                <div className="text-xs text-slate-600"><strong>Scenes:</strong> {c.scenes}</div>
                <div className="text-xs text-slate-600"><strong>Voiceover:</strong> {c.voiceover}</div>
                <div className="text-xs text-slate-500"><strong>Caption:</strong> {c.caption} {c.hashtags}</div>
                <div className="text-xs text-violet-700 font-medium">CTA: {c.cta}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Instagram Reels</h3>
              <div className="space-y-3">
                {pack.instagramReelsScripts.map((r, i) => (
                  <div key={i} className="text-xs border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="font-semibold text-slate-900">{r.title}</div>
                    <div className="text-slate-600">{r.script}</div>
                    <div className="text-violet-700">{r.cta}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">YouTube Shorts</h3>
              <div className="space-y-3">
                {pack.youtubeShortsScripts.map((y, i) => (
                  <div key={i} className="text-xs border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="font-semibold text-slate-900">{y.title}</div>
                    <div className="text-slate-600">{y.script}</div>
                    <div className="text-violet-700">{y.cta}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Pinterest Ideas</h3>
              <div className="space-y-3">
                {pack.pinterestIdeas.map((p, i) => (
                  <div key={i} className="text-xs border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="font-semibold text-slate-900">{p.pinTitle}</div>
                    <div className="text-slate-500">Board: {p.board}</div>
                    <div className="text-slate-600">{p.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Content Calendar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Calendar className="w-4 h-4 text-violet-700" />
          <h2 className="text-base font-semibold text-slate-900">Marketing Calendar & Approval Queue</h2>
        </div>
        {campaigns.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No drafts scheduled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 px-4 font-medium">Channel</th>
                  <th className="py-2 px-4 font-medium">Title</th>
                  <th className="py-2 px-4 font-medium">Status</th>
                  <th className="py-2 pl-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{c.scheduledDate || 'Unscheduled'}</td>
                    <td className="py-2.5 px-4 text-xs capitalize text-slate-700">{c.channel.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{c.title}</td>
                    <td className="py-2.5 px-4 text-xs">
                      {c.status === 'approved' ? (
                        <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                        </span>
                      ) : (
                        <span className="text-amber-700 capitalize">{c.status.replace('_', ' ')}</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-4 text-right">
                      {c.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => updateCampaign(c.id, { status: 'approved' })}
                          className="text-xs font-medium text-violet-700 hover:underline cursor-pointer"
                        >
                          Approve Draft
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ChannelManagerView({ channel }: { channel: 'tiktok' | 'instagram' }) {
  const { campaigns, integrations } = useWorkspace();
  const integrationId = channel === 'tiktok' ? 'tiktok' : 'meta';
  const status = integrations.find((i) => i.id === integrationId);
  const channelDrafts = campaigns.filter((c) => c.channel === channel);
  const title = channel === 'tiktok' ? 'TikTok Manager' : 'Instagram Manager';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 mt-1">
          Authorized official API publishing only · Owner approval required until publishing permissions are verified
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-slate-900">{status?.name || title}</div>
          <div className="text-xs text-slate-500 mt-1">{status?.notes}</div>
        </div>
        <span className={`text-xs font-medium whitespace-nowrap ${status?.configured ? 'text-emerald-700' : 'text-amber-700'}`}>
          {status?.configured ? 'Credentials Present' : 'Disconnected — Setup Required'}
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Drafts Queue ({channelDrafts.length})</h2>
        {channelDrafts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No {channel} drafts yet. Generate a pack inside Marketing Studio and export or approve drafts before publishing.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {channelDrafts.map((d) => (
              <div key={d.id} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900">{d.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{d.hook}</div>
                  <div className="text-xs text-slate-400 mt-1">{d.caption}</div>
                </div>
                <span className="text-xs font-medium text-slate-600 capitalize whitespace-nowrap">
                  {d.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
