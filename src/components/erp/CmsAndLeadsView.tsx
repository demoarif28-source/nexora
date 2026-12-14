import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createCustomer,
  createProject,
  deleteCmsDocument,
  saveSiteSettings,
  syncMissingDefaultPortfolio,
  syncMissingDefaultServices,
  updateLeadStatus,
  upsertCmsDocument,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import { DEFAULT_SITE_SETTINGS } from '../../data/defaults';
import type {
  BlogPost,
  FaqItem,
  Lead,
  LeadStatus,
  MediaFile,
  PortfolioProject,
  ProjectCategory,
  ServiceItem,
  SiteSettings,
  Testimonial,
} from '../../types/nexora';
import { formatUSD, getEffectiveHourlyRate, todayKarachiDate } from '../../utils/accounting';
import { compressImageToDataUrl } from '../../utils/exporters';

interface Props {
  mode: 'cms' | 'leads';
  dataset: ErpDataset;
  actor: ActorInfo;
  onRefresh: () => Promise<void>;
}

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Negotiating', 'Converted', 'Rejected'];

export const CmsAndLeadsView: React.FC<Props> = ({ mode, dataset, actor, onRefresh }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // ---------------- LEADS STATE ----------------
  const [leadFilter, setLeadFilter] = useState<'All' | LeadStatus>('All');
  const [leadTypeFilter, setLeadTypeFilter] = useState<'All' | 'quote' | 'contact'>('All');
  const [leadSearch, setLeadSearch] = useState('');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [convertModalLead, setConvertModalLead] = useState<Lead | null>(null);
  const [convertPrjForm, setConvertPrjForm] = useState({
    title: '',
    category: 'Website Development' as ProjectCategory,
    price: '220',
    deliveryDate: todayKarachiDate(),
  });

  // ---------------- CMS STATE ----------------
  const [cmsTab, setCmsTab] = useState<'profile' | 'media' | 'services' | 'portfolio' | 'content' | 'legal'>('profile');
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(() => ({ ...dataset.settings }));

  // Media modal/upload
  const [mediaSlot, setMediaSlot] = useState<MediaFile['slot']>('general');
  const [mediaName, setMediaName] = useState('');

  // Service modal
  const [showSrvModal, setShowSrvModal] = useState(false);
  const [editingSrv, setEditingSrv] = useState<ServiceItem | null>(null);
  const [srvForm, setSrvForm] = useState({
    title: '',
    category: 'Website Development',
    description: '',
    subServicesText: '',
    pricePkr: '220',
    hourlyRate: '12',
    available: true,
    imageUrl: '',
    showcaseUrl: '/portfolio',
    sortOrder: '1',
  });

  // Portfolio modal
  const [showPfModal, setShowPfModal] = useState(false);
  const [editingPf, setEditingPf] = useState<PortfolioProject | null>(null);
  const [pfForm, setPfForm] = useState({
    title: '',
    description: '',
    category: 'Web Development' as PortfolioProject['category'],
    imageUrl: '',
    projectUrl: '',
    completionDate: todayKarachiDate(),
    metrics: '',
    featured: false,
    published: true,
  });

  // Testimonial modal
  const [showTestModal, setShowTestModal] = useState(false);
  const [editingTest, setEditingTest] = useState<Testimonial | null>(null);
  const [testForm, setTestForm] = useState({
    clientName: '',
    role: '',
    company: '',
    quote: '',
    outcome: '',
    published: true,
  });

  // Blog modal
  const [showBlogModal, setShowBlogModal] = useState(false);
  const [editingBlog, setEditingBlog] = useState<BlogPost | null>(null);
  const [blogForm, setBlogForm] = useState({
    title: '',
    slug: '',
    category: 'Engineering',
    excerpt: '',
    content: '',
    imageUrl: '',
    published: true,
    publishedAt: todayKarachiDate(),
  });

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return dataset.leads.filter((l) => {
      if (leadFilter !== 'All' && l.status !== leadFilter) return false;
      if (leadTypeFilter !== 'All' && l.type !== leadTypeFilter) return false;
      if (!q) return true;
      return (
        l.leadCode.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        (l.requiredService || '').toLowerCase().includes(q)
      );
    });
  }, [dataset.leads, leadFilter, leadTypeFilter, leadSearch]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  // ---------------- LEAD ACTIONS ----------------
  const handleLeadStatusChange = async (lead: Lead, status: LeadStatus) => {
    setBusy(true);
    setError(null);
    try {
      await updateLeadStatus(actor, lead.id, status, lead.convertedCustomerId || '');
      await onRefresh();
      showToast(`${lead.leadCode} marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update lead.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertLeadCustomerOnly = async (lead: Lead) => {
    setBusy(true);
    setError(null);
    try {
      const custId = await createCustomer(actor, dataset.customers, {
        fullName: lead.customerName,
        businessName: '',
        phone: lead.phone,
        whatsapp: lead.phone,
        email: lead.email,
        address: '',
        category: 'Corporate',
        registrationDate: todayKarachiDate(),
        notes: `Converted from ${lead.leadCode} (${lead.type}): ${lead.message.slice(0, 300)}`,
        openingBalance: 0,
      });
      await updateLeadStatus(actor, lead.id, 'Converted', custId);
      await onRefresh();
      setSelectedLead(null);
      showToast(`Converted ${lead.customerName} to CRM Customer.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertLeadWithProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertModalLead) return;
    setBusy(true);
    setError(null);
    try {
      const custId = await createCustomer(actor, dataset.customers, {
        fullName: convertModalLead.customerName,
        businessName: '',
        phone: convertModalLead.phone,
        whatsapp: convertModalLead.phone,
        email: convertModalLead.email,
        address: '',
        category: 'Corporate',
        registrationDate: todayKarachiDate(),
        notes: `Converted from ${convertModalLead.leadCode}`,
        openingBalance: 0,
      });
      await createProject(
        actor,
        dataset.projects,
        dataset.projectPayments,
        dataset.income,
        dataset.ledgerEntries,
        dataset.accountTransactions,
        {
          customerId: custId,
          customerName: convertModalLead.customerName,
          title: convertPrjForm.title.trim() || `${convertModalLead.requiredService || 'Custom Project'}`,
          category: convertPrjForm.category,
          description: convertModalLead.message,
          price: Number(convertPrjForm.price) || 0,
          advancePayment: 0,
          startDate: todayKarachiDate(),
          deliveryDate: convertPrjForm.deliveryDate,
          status: 'New',
          attachments: [],
          internalNotes: `Budget hint: ${convertModalLead.budget || 'N/A'}`,
        },
      );
      await updateLeadStatus(actor, convertModalLead.id, 'Converted', custId);
      setConvertModalLead(null);
      await onRefresh();
      showToast(`Created CRM customer and active project from ${convertModalLead.leadCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert lead to project.');
    } finally {
      setBusy(false);
    }
  };

  // ---------------- CMS SAVE ACTIONS ----------------
  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveSiteSettings(actor, settingsForm);
      await onRefresh();
      showToast('Corporate website settings saved and published live.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save site settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSlotImage = async (
    file: File,
    slotField: 'logoUrl' | 'faviconUrl' | 'proprietorPhotoUrl' | 'companyPhotoUrl',
    slotLabel: MediaFile['slot'],
  ) => {
    setBusy(true);
    setError(null);
    try {
      const maxW = slotField === 'faviconUrl' ? 256 : slotField === 'logoUrl' ? 480 : 900;
      const { dataUrl, mimeType, sizeBytes } = await compressImageToDataUrl(file, maxW, 0.78);
      if (dataUrl.length > 380000) {
        throw new Error('Compressed image still exceeds 380KB limit. Please choose a smaller image.');
      }
      const updated = { ...settingsForm, [slotField]: dataUrl };
      setSettingsForm(updated);
      await upsertCmsDocument(
        actor,
        'media_files',
        null,
        {
          name: file.name.slice(0, 120),
          slot: slotLabel,
          url: dataUrl,
          mimeType,
          sizeBytes,
          published: true,
        },
        file.name,
      );
      await saveSiteSettings(actor, updated);
      await onRefresh();
      showToast(`Uploaded and assigned ${slotLabel} image.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadLibraryMedia = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const { dataUrl, mimeType, sizeBytes } = await compressImageToDataUrl(file, 960, 0.78);
      if (dataUrl.length > 420000) {
        throw new Error('Image too large after compression. Please select a smaller photo.');
      }
      const label = mediaName.trim() || file.name.slice(0, 100);
      await upsertCmsDocument(
        actor,
        'media_files',
        null,
        {
          name: label,
          slot: mediaSlot,
          url: dataUrl,
          mimeType,
          sizeBytes,
          published: true,
        },
        label,
      );
      setMediaName('');
      await onRefresh();
      showToast(`Added "${label}" to Media Library.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignMediaToSlot = async (m: MediaFile) => {
    const slotMap: Partial<Record<MediaFile['slot'], keyof SiteSettings>> = {
      logo: 'logoUrl',
      favicon: 'faviconUrl',
      proprietor: 'proprietorPhotoUrl',
      company: 'companyPhotoUrl',
    };
    const key = slotMap[m.slot];
    if (!key) {
      navigator.clipboard?.writeText(m.url);
      showToast('Copied asset URL to clipboard for portfolio/service use.');
      return;
    }
    setBusy(true);
    try {
      const updated = { ...settingsForm, [key]: m.url };
      setSettingsForm(updated);
      await saveSiteSettings(actor, updated);
      await onRefresh();
      showToast(`Assigned "${m.name}" to ${m.slot} slot.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const subServices = srvForm.subServicesText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await upsertCmsDocument(
        actor,
        'services',
        editingSrv?.id || null,
        {
          title: srvForm.title.trim(),
          category: srvForm.category.trim(),
          description: srvForm.description.trim(),
          subServices,
          pricePkr: Number(srvForm.pricePkr) || 0,
          hourlyRate: Number(srvForm.hourlyRate) || 0,
          available: srvForm.available,
          imageUrl: srvForm.imageUrl.trim(),
          showcaseUrl: srvForm.showcaseUrl.trim(),
          sortOrder: Number(srvForm.sortOrder) || 1,
        },
        srvForm.title.trim(),
      );
      setShowSrvModal(false);
      await onRefresh();
      showToast('Service saved and synced to public website.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await upsertCmsDocument(
        actor,
        'portfolio_projects',
        editingPf?.id || null,
        {
          title: pfForm.title.trim(),
          description: pfForm.description.trim(),
          category: pfForm.category,
          imageUrl: pfForm.imageUrl.trim(),
          projectUrl: pfForm.projectUrl.trim(),
          completionDate: pfForm.completionDate,
          metrics: pfForm.metrics.trim(),
          featured: pfForm.featured,
          published: pfForm.published,
        },
        pfForm.title.trim(),
      );
      setShowPfModal(false);
      await onRefresh();
      showToast('Portfolio item saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save portfolio project.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await upsertCmsDocument(
        actor,
        'testimonials',
        editingTest?.id || null,
        {
          clientName: testForm.clientName.trim(),
          role: testForm.role.trim(),
          company: testForm.company.trim(),
          quote: testForm.quote.trim(),
          outcome: testForm.outcome.trim(),
          published: testForm.published,
        },
        testForm.clientName.trim(),
      );
      setShowTestModal(false);
      await onRefresh();
      showToast('Testimonial saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save testimonial.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const slug =
        blogForm.slug.trim() ||
        blogForm.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      await upsertCmsDocument(
        actor,
        'blog_posts',
        editingBlog?.id || null,
        {
          title: blogForm.title.trim(),
          slug,
          category: blogForm.category.trim(),
          excerpt: blogForm.excerpt.trim(),
          content: blogForm.content.trim(),
          imageUrl: blogForm.imageUrl.trim(),
          published: blogForm.published,
          publishedAt: blogForm.publishedAt || todayKarachiDate(),
        },
        blogForm.title.trim(),
      );
      setShowBlogModal(false);
      await onRefresh();
      showToast('Article saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save blog article.');
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // RENDER LEADS MODE
  // =========================================================================
  if (mode === 'leads') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Leads & Public Inquiries</h1>
            <p className="text-xs text-slate-500 mt-1">
              Live Contact Us and Free Quote submissions directly from the NEXORA corporate website.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={leadTypeFilter}
              onChange={(e) => setLeadTypeFilter(e.target.value as typeof leadTypeFilter)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="All">All Types</option>
              <option value="quote">Quote Requests</option>
              <option value="contact">Contact Messages</option>
            </select>
            <input
              value={leadSearch}
              onChange={(e) => setLeadSearch(e.target.value)}
              placeholder="Search name, phone, service..."
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 w-56"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['All', ...LEAD_STATUSES] as const).map((st) => {
            const count =
              st === 'All'
                ? dataset.leads.length
                : dataset.leads.filter((l) => l.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setLeadFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  leadFilter === st
                    ? 'bg-[#6A102E] text-white font-semibold'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead ID</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Service & Budget</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-[#6A102E]">{lead.leadCode}</td>
                  <td className="px-4 py-3">
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] uppercase">
                      {lead.type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{lead.customerName}</div>
                    <div className="text-[11px] text-slate-500">
                      {lead.phone} · {lead.email}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-700">{lead.requiredService || 'General Inquiry'}</div>
                    {lead.budget && <div className="text-[11px] text-emerald-700">{lead.budget}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      disabled={busy}
                      value={lead.status}
                      onChange={(e) => handleLeadStatusChange(lead, e.target.value as LeadStatus)}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-900"
                    >
                      {LEAD_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedLead(lead)}
                        className="rounded border border-slate-200 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                      >
                        Inspect
                      </button>
                      {lead.status !== 'Converted' && (
                        <button
                          type="button"
                          onClick={() => {
                            setConvertModalLead(lead);
                            setConvertPrjForm({
                              title: lead.requiredService
                                ? `${lead.requiredService} — ${lead.customerName}`
                                : `Project for ${lead.customerName}`,
                              category: lead.requiredService?.includes('Graphic')
                                ? 'Graphic Design'
                                : lead.requiredService?.includes('Software')
                                ? 'Software Development'
                                : 'Website Development',
                              price: '550',
                              deliveryDate: todayKarachiDate(),
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded bg-[#6A102E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#82153A]"
                        >
                          <UserPlus className="h-3 w-3" /> Convert
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!filteredLeads.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No matching leads found yet. Public Contact & Quote submissions appear here immediately.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Inspect Lead Modal */}
        {selectedLead && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <div className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono text-xs text-[#6A102E]">{selectedLead.leadCode}</span>
                  <h3 className="font-display text-lg font-bold text-slate-900">{selectedLead.customerName}</h3>
                </div>
                <button type="button" onClick={() => setSelectedLead(null)} className="text-slate-500 hover:text-slate-900">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">Phone:</span> <span className="text-slate-900">{selectedLead.phone}</span>
                </div>
                <div>
                  <span className="text-slate-500">Email:</span> <span className="text-slate-900">{selectedLead.email}</span>
                </div>
                <div>
                  <span className="text-slate-500">Service:</span>{' '}
                  <span className="text-slate-900">{selectedLead.requiredService || 'General'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Budget:</span>{' '}
                  <span className="text-emerald-700">{selectedLead.budget || 'Not specified'}</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 whitespace-pre-wrap">
                {selectedLead.message}
              </div>
              {selectedLead.attachmentDataUrl && (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs">
                  <span className="text-slate-600">Attachment: {selectedLead.attachmentName || 'File'}</span>
                  <a
                    href={selectedLead.attachmentDataUrl}
                    download={selectedLead.attachmentName || 'lead-attachment'}
                    className="text-[#6A102E] hover:underline"
                  >
                    Download Attachment
                  </a>
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {selectedLead.status !== 'Converted' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleConvertLeadCustomerOnly(selectedLead)}
                    className="rounded-lg border border-[#6A102E]/35 px-4 py-2 text-xs font-semibold text-[#6A102E] hover:bg-[#6A102E]/5"
                  >
                    Convert to Customer Only
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Convert to Customer + Project Modal */}
        {convertModalLead && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form
              onSubmit={handleConvertLeadWithProject}
              className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">Convert Lead to Customer + Project</h3>
                <button type="button" onClick={() => setConvertModalLead(null)} className="text-slate-500 hover:text-slate-900">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Client: <strong className="text-slate-900">{convertModalLead.customerName}</strong> ({convertModalLead.phone})
              </p>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Project Title *</label>
                  <input
                    required
                    value={convertPrjForm.title}
                    onChange={(e) => setConvertPrjForm((f) => ({ ...f, title: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 mb-1">Category</label>
                    <select
                      value={convertPrjForm.category}
                      onChange={(e) =>
                        setConvertPrjForm((f) => ({ ...f, category: e.target.value as ProjectCategory }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    >
                      <option value="Website Development">Website Development</option>
                      <option value="Software Development">Software Development</option>
                      <option value="Graphic Design">Graphic Design</option>
                      <option value="Digital Marketing & SEO">Digital Marketing & SEO</option>
                      <option value="Mobile App Development">Mobile App Development</option>
                      <option value="Other Services">Other Services</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Agreed Price (USD)</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={convertPrjForm.price}
                      onChange={(e) => setConvertPrjForm((f) => ({ ...f, price: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Estimated Delivery Date</label>
                  <input
                    type="date"
                    required
                    value={convertPrjForm.deliveryDate}
                    onChange={(e) => setConvertPrjForm((f) => ({ ...f, deliveryDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleConvertLeadCustomerOnly(convertModalLead)}
                  disabled={busy}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-600 hover:bg-slate-100"
                >
                  Customer Only
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A]"
                >
                  {busy ? 'Converting...' : 'Create Customer & Project'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER CMS MODE
  // =========================================================================
  const faqList: FaqItem[] = settingsForm.faqItems || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Website CMS & Media Manager</h1>
          <p className="text-xs text-slate-500 mt-1">
            Control all public corporate pages, proprietor & studio pictures, services, portfolio, testimonials, and blog posts.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
          {[
            { id: 'profile', label: 'Company & Slots' },
            { id: 'media', label: 'Media Library' },
            { id: 'services', label: `Services (${dataset.services.length})` },
            { id: 'portfolio', label: `Portfolio (${dataset.portfolio.length})` },
            { id: 'content', label: 'Testimonials & Blog' },
            { id: 'legal', label: 'Legal & FAQ' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCmsTab(tab.id as typeof cmsTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                cmsTab === tab.id
                  ? 'bg-[#6A102E] text-white font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}

      {/* TAB 1: CORPORATE PROFILE & IMAGE SLOTS */}
      {cmsTab === 'profile' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* Dedicated Uploadable Corporate & Proprietor Slots */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                label: 'Proprietor Portrait (David)',
                field: 'proprietorPhotoUrl' as const,
                slot: 'proprietor' as const,
                hint: 'Displayed on About Us executive card',
              },
              {
                label: 'Company Office / Studio Photo',
                field: 'companyPhotoUrl' as const,
                slot: 'company' as const,
                hint: 'Displayed on About Us & Contact pages',
              },
              {
                label: 'Brand Logo',
                field: 'logoUrl' as const,
                slot: 'logo' as const,
                hint: 'Shown in Header, Footer & Invoices',
              },
              {
                label: 'Website Favicon',
                field: 'faviconUrl' as const,
                slot: 'favicon' as const,
                hint: 'Browser tab icon (square PNG/SVG)',
              },
            ].map((item) => {
              const currentUrl = settingsForm[item.field] || '';
              return (
                <div
                  key={item.field}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.hint}</div>
                  </div>
                  <div className="h-32 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden">
                    {currentUrl ? (
                      <img src={currentUrl} alt={item.label} className="h-full w-full object-cover" />
                    ) : (
                      <div className="text-center text-[11px] text-slate-500 px-3">
                        <ImageIcon className="h-6 w-6 mx-auto mb-1 text-slate-600" />
                        Upload slot ready
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6A102E]/10 border border-[#6A102E]/25 px-3 py-1.5 text-[11px] font-medium text-[#6A102E] hover:bg-[#6A102E]/15">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadSlotImage(f, item.field, item.slot);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {currentUrl && (
                      <button
                        type="button"
                        onClick={() => setSettingsForm((s) => ({ ...s, [item.field]: '' }))}
                        className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] text-rose-700 hover:bg-rose-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900">Corporate Identity & Contact</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Company Name</label>
                <input
                  required
                  value={settingsForm.companyName}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, companyName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tagline</label>
                <input
                  required
                  value={settingsForm.tagline}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, tagline: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Proprietor</label>
                <input
                  required
                  value={settingsForm.proprietor}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, proprietor: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Location</label>
                <input
                  required
                  value={settingsForm.location}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, location: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Phone</label>
                <input
                  required
                  value={settingsForm.phone}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, phone: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">WhatsApp Number</label>
                <input
                  value={settingsForm.whatsapp || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, whatsapp: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Public Contact Email</label>
                <input
                  type="email"
                  value={settingsForm.email || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Google Maps Location URL</label>
                <input
                  value={settingsForm.mapsUrl || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, mapsUrl: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 text-xs pt-2 border-t border-slate-200">
              <div>
                <label className="block text-slate-500 mb-1">Homepage Hero Title</label>
                <input
                  value={settingsForm.heroTitle || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, heroTitle: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">SEO Page Title</label>
                <input
                  value={settingsForm.seoTitle || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, seoTitle: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-slate-500 mb-1">Homepage Hero Subtitle</label>
                <textarea
                  rows={2}
                  value={settingsForm.heroSubtitle || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, heroSubtitle: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">About Us Introduction</label>
                <textarea
                  rows={3}
                  value={settingsForm.aboutIntro || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, aboutIntro: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">SEO Meta Description</label>
                <textarea
                  rows={3}
                  value={settingsForm.seoDescription || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, seoDescription: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Company Vision</label>
                <textarea
                  rows={2}
                  value={settingsForm.vision || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, vision: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Company Mission</label>
                <textarea
                  rows={2}
                  value={settingsForm.mission || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, mission: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Our Expertise</label>
                <textarea
                  rows={2}
                  value={settingsForm.expertise || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, expertise: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Professional Approach</label>
                <textarea
                  rows={2}
                  value={settingsForm.approach || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, approach: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs pt-2 border-t border-slate-200">
              {(['linkedin', 'facebook', 'instagram', 'github', 'youtube'] as const).map((net) => (
                <div key={net}>
                  <label className="block text-slate-500 mb-1 capitalize">{net} URL</label>
                  <input
                    value={settingsForm.socialLinks?.[net] || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        socialLinks: { ...(s.socialLinks || {}), [net]: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">Header Navigation & Custom Links</h3>
                  <p className="text-[11px] text-slate-500">
                    Manage website menu labels, routes (/portfolio, /services), or external URLs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSettingsForm((s) => ({
                      ...s,
                      navMenus: [...(s.navMenus || []), { label: 'Showcase', path: '/portfolio', visible: true }],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#6A102E]/30 px-2.5 py-1 text-[11px] font-semibold text-[#6A102E] hover:bg-[#6A102E]/5"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Menu Link
                </button>
              </div>
              <div className="grid gap-2 md:grid-cols-2">
                {(settingsForm.navMenus || []).map((menu, idx) => (
                  <div key={idx} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <input
                      value={menu.label}
                      placeholder="Label"
                      onChange={(e) => {
                        const next = [...(settingsForm.navMenus || [])];
                        next[idx] = { ...menu, label: e.target.value };
                        setSettingsForm((s) => ({ ...s, navMenus: next }));
                      }}
                      className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
                    />
                    <input
                      value={menu.path}
                      placeholder="/portfolio or https://..."
                      onChange={(e) => {
                        const next = [...(settingsForm.navMenus || [])];
                        next[idx] = { ...menu, path: e.target.value };
                        setSettingsForm((s) => ({ ...s, navMenus: next }));
                      }}
                      className="flex-1 min-w-0 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 font-mono"
                    />
                    <label className="flex items-center gap-1 text-[11px] text-slate-700 shrink-0">
                      <input
                        type="checkbox"
                        checked={menu.visible !== false}
                        onChange={(e) => {
                          const next = [...(settingsForm.navMenus || [])];
                          next[idx] = { ...menu, visible: e.target.checked };
                          setSettingsForm((s) => ({ ...s, navMenus: next }));
                        }}
                      />
                      Show
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((s) => ({
                          ...s,
                          navMenus: (s.navMenus || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-rose-600 p-1 hover:bg-rose-50 rounded"
                      aria-label="Remove menu item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">Homepage Christmas / Promotional Offer Banner</h3>
                  <p className="text-[11px] text-slate-500">
                    Controls the large featured discount banner and hero picture on the public homepage.
                  </p>
                </div>
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={(settingsForm.promoBanner ?? DEFAULT_SITE_SETTINGS.promoBanner)!.enabled}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        promoBanner: {
                          ...(s.promoBanner || DEFAULT_SITE_SETTINGS.promoBanner!),
                          enabled: e.target.checked,
                        },
                      }))
                    }
                  />
                  Show Banner on Homepage
                </label>
              </div>
              {(() => {
                const pb = settingsForm.promoBanner || DEFAULT_SITE_SETTINGS.promoBanner!;
                const setPb = (patch: Partial<NonNullable<SiteSettings['promoBanner']>>) =>
                  setSettingsForm((s) => ({
                    ...s,
                    promoBanner: { ...(s.promoBanner || DEFAULT_SITE_SETTINGS.promoBanner!), ...patch },
                  }));
                return (
                  <div className="grid gap-3 md:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <label className="block text-slate-500 mb-1">Offer Badge</label>
                      <input
                        value={pb.badge}
                        onChange={(e) => setPb({ badge: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Discount Percent (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={pb.discountPercent}
                        onChange={(e) => setPb({ discountPercent: Number(e.target.value) || 10 })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Promo Code</label>
                      <input
                        value={pb.discountCode}
                        onChange={(e) => setPb({ discountCode: e.target.value.toUpperCase() })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 font-mono"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-slate-500 mb-1">Banner Headline</label>
                      <input
                        value={pb.title}
                        onChange={(e) => setPb({ title: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">CTA Button Text</label>
                      <input
                        value={pb.ctaText}
                        onChange={(e) => setPb({ ctaText: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-slate-500 mb-1">Banner Description</label>
                      <textarea
                        rows={2}
                        value={pb.subtitle}
                        onChange={(e) => setPb({ subtitle: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[200px]">
                        <label className="block text-slate-500 mb-1">Hero Banner Picture URL</label>
                        <input
                          value={pb.imageUrl || ''}
                          onChange={(e) => setPb({ imageUrl: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                        />
                      </div>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[#6A102E]/35 bg-white px-3 py-2 font-medium text-[#6A102E] hover:bg-[#6A102E]/5">
                        <Upload className="h-3.5 w-3.5" />
                        Upload Banner Photo
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const { dataUrl } = await compressImageToDataUrl(f, 1024, 0.78);
                            if (dataUrl.length > 380000) {
                              setError('Compressed banner image exceeds 380KB limit.');
                              return;
                            }
                            setPb({ imageUrl: dataUrl });
                          }}
                        />
                      </label>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900">Website Order Booking & Crypto Checkout Settings</h3>
                  <p className="text-[11px] text-slate-500">
                    Controls direct website order booking, receiving crypto wallet address, accepted networks, and payment instructions.
                  </p>
                </div>
                <label className="flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={settingsForm.orderBookingEnabled !== false}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        orderBookingEnabled: e.target.checked,
                      }))
                    }
                  />
                  Enable Website Order Booking
                </label>
              </div>
              <div className="grid gap-3 md:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <label className="block text-slate-500 mb-1">Receiving Crypto Wallet Address</label>
                  <input
                    value={settingsForm.cryptoWalletAddress || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, cryptoWalletAddress: e.target.value }))
                    }
                    placeholder="e.g., TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Accepted Crypto Networks (comma separated)</label>
                  <input
                    value={(settingsForm.cryptoNetworks || []).join(', ')}
                    onChange={(e) =>
                      setSettingsForm((s) => ({
                        ...s,
                        cryptoNetworks: e.target.value
                          .split(',')
                          .map((n) => n.trim())
                          .filter(Boolean),
                      }))
                    }
                    placeholder="USDT (TRC20), USDT (ERC20), BTC, ETH, USDC"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-slate-500 mb-1">Order Checkout Instructions</label>
                  <textarea
                    rows={2}
                    value={settingsForm.orderInstructions || ''}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, orderInstructions: e.target.value }))
                    }
                    placeholder="Send exact USD equivalent in Crypto to the wallet above and attach or paste your TXID..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#82153A]"
              >
                <Save className="h-4 w-4" /> {busy ? 'Saving...' : 'Publish Corporate Profile'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: MEDIA LIBRARY */}
      {cmsTab === 'media' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3 text-xs">
            <div className="flex-1 min-w-[180px]">
              <label className="block text-slate-500 mb-1">Asset Label</label>
              <input
                value={mediaName}
                onChange={(e) => setMediaName(e.target.value)}
                placeholder="e.g., Studio Reception or ERP Mockup"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Target Slot</label>
              <select
                value={mediaSlot}
                onChange={(e) => setMediaSlot(e.target.value as MediaFile['slot'])}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
              >
                <option value="general">General Media</option>
                <option value="proprietor">Proprietor Portrait</option>
                <option value="company">Company Office</option>
                <option value="logo">Logo</option>
                <option value="favicon">Favicon</option>
                <option value="portfolio">Portfolio</option>
                <option value="service">Service</option>
              </select>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white hover:bg-[#82153A]">
              <Upload className="h-4 w-4" /> Upload Image
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadLibraryMedia(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dataset.mediaFiles.map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="h-40 bg-slate-50 flex items-center justify-center">
                  <img src={m.url} alt={m.name} className="h-full w-full object-cover" />
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-medium text-slate-900 truncate">{m.name}</div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-slate-600">{m.slot}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleAssignMediaToSlot(m)}
                      className="rounded border border-[#6A102E]/35 px-2.5 py-1 text-[11px] text-[#6A102E] hover:bg-[#6A102E]/5"
                    >
                      {['logo', 'favicon', 'proprietor', 'company'].includes(m.slot) ? 'Set Live' : 'Copy URL'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCmsDocument(actor, 'media_files', m.id, m.name);
                        await onRefresh();
                      }}
                      className="text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {!dataset.mediaFiles.length && (
              <div className="col-span-full rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                No uploaded images in the Media Library yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SERVICES */}
      {cmsTab === 'services' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const added = await syncMissingDefaultServices(actor, dataset.services);
                  await onRefresh();
                  showToast(
                    added > 0
                      ? `Synced ${added} IT & Digital Marketing services with dual Contract & Hourly USD pricing.`
                      : 'All 16 default IT & Digital Marketing services are already synced with Contract & Hourly pricing.',
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Service sync failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-[#6A102E]/40 bg-white px-4 py-2 text-xs font-semibold text-[#6A102E] hover:bg-[#6A102E]/5"
            >
              <Layers className="h-4 w-4" /> Sync Default Services & Dual Pricing
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingSrv(null);
                setSrvForm({
                  title: '',
                  category: 'Website Development',
                  description: '',
                  subServicesText: '',
                  pricePkr: '220',
                  hourlyRate: '12',
                  available: true,
                  imageUrl: '',
                  showcaseUrl: '/portfolio',
                  sortOrder: String(dataset.services.length + 1),
                });
                setShowSrvModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Add Service
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {dataset.services.map((srv) => (
              <div key={srv.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between">
                {srv.imageUrl ? (
                  <div className="h-36 w-full bg-slate-100 overflow-hidden">
                    <img src={srv.imageUrl} alt={srv.title} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  </div>
                ) : null}
                <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] uppercase tracking-wider text-[#6A102E]">{srv.category}</div>
                        <h3 className="font-display text-base font-bold text-slate-900">{srv.title}</h3>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-emerald-700">
                          {formatUSD(srv.pricePkr)} <span className="text-[10px] font-sans text-slate-500">Contract</span>
                        </div>
                        <div className="font-mono text-xs font-semibold text-[#6A102E]">
                          {formatUSD(getEffectiveHourlyRate(srv))}/hr <span className="text-[10px] font-sans text-slate-500">Hourly</span>
                        </div>
                      </div>
                    </div>
                <p className="text-xs text-slate-600">{srv.description}</p>
                {srv.showcaseUrl && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6A102E] truncate">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Link: {srv.showcaseUrl}</span>
                  </div>
                )}
                    <div className="flex flex-wrap gap-1.5">
                      {srv.subServices.map((sub) => (
                        <span key={sub} className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {sub}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                  <span className={srv.available ? 'text-emerald-700' : 'text-slate-500'}>
                    {srv.available ? 'Visible on Website' : 'Hidden'}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSrv(srv);
                        setSrvForm({
                          title: srv.title,
                          category: srv.category,
                          description: srv.description,
                          subServicesText: srv.subServices.join(', '),
                          pricePkr: String(srv.pricePkr),
                          hourlyRate: String(getEffectiveHourlyRate(srv)),
                          available: srv.available,
                          imageUrl: srv.imageUrl || '',
                          showcaseUrl: srv.showcaseUrl || '',
                          sortOrder: String(srv.sortOrder ?? 1),
                        });
                        setShowSrvModal(true);
                      }}
                      className="rounded border border-slate-200 px-3 py-1 text-slate-700 hover:bg-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCmsDocument(actor, 'services', srv.id, srv.title);
                        await onRefresh();
                      }}
                      className="rounded border border-rose-200 px-2.5 py-1 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: PORTFOLIO */}
      {cmsTab === 'portfolio' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const added = await syncMissingDefaultPortfolio(actor, dataset.portfolio);
                  await onRefresh();
                  showToast(
                    added > 0
                      ? `Synced ${added} portfolio project(s) across all categories.`
                      : 'All category portfolio projects are already synced.',
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Portfolio sync failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-[#6A102E]/40 bg-white px-4 py-2 text-xs font-semibold text-[#6A102E] hover:bg-[#6A102E]/5"
            >
              <Layers className="h-4 w-4" /> Sync All Category Portfolio Projects
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingPf(null);
                setPfForm({
                  title: '',
                  description: '',
                  category: 'Web Development',
                  imageUrl: '',
                  projectUrl: '',
                  completionDate: todayKarachiDate(),
                  metrics: '',
                  featured: false,
                  published: true,
                });
                setShowPfModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> Add Portfolio Project
            </button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {dataset.portfolio.map((pf) => (
              <div key={pf.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                <div className="h-40 bg-slate-50 relative">
                  {pf.imageUrl ? (
                    <img src={pf.imageUrl} alt={pf.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-slate-500">No Image</div>
                  )}
                  <div className="absolute top-2 right-2 flex gap-1.5">
                    {pf.featured && (
                      <span className="rounded bg-[#6A102E] px-2 py-0.5 text-[10px] font-bold text-white">
                        Featured
                      </span>
                    )}
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        pf.published ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {pf.published ? 'Published' : 'Hidden'}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-[11px] text-[#6A102E]">{pf.category}</div>
                    <h3 className="font-display text-sm font-bold text-slate-900">{pf.title}</h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{pf.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await upsertCmsDocument(
                            actor,
                            'portfolio_projects',
                            pf.id,
                            { published: !pf.published },
                            pf.title,
                          );
                          await onRefresh();
                        }}
                        className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title={pf.published ? 'Hide from website' : 'Publish to website'}
                      >
                        {pf.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await upsertCmsDocument(
                            actor,
                            'portfolio_projects',
                            pf.id,
                            { featured: !pf.featured },
                            pf.title,
                          );
                          await onRefresh();
                        }}
                        className="rounded border border-slate-200 p-1.5 text-[#6A102E] hover:bg-slate-100"
                        title="Toggle Featured"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPf(pf);
                          setPfForm({
                            title: pf.title,
                            description: pf.description,
                            category: pf.category,
                            imageUrl: pf.imageUrl || '',
                            projectUrl: pf.projectUrl || '',
                            completionDate: pf.completionDate || todayKarachiDate(),
                            metrics: pf.metrics || '',
                            featured: pf.featured,
                            published: pf.published,
                          });
                          setShowPfModal(true);
                        }}
                        className="rounded border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsDocument(actor, 'portfolio_projects', pf.id, pf.title);
                          await onRefresh();
                        }}
                        className="text-rose-600 hover:text-rose-700 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: TESTIMONIALS & BLOG */}
      {cmsTab === 'content' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Testimonials */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Client Testimonials</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingTest(null);
                  setTestForm({ clientName: '', role: '', company: '', quote: '', outcome: '', published: true });
                  setShowTestModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            <div className="space-y-3">
              {dataset.testimonials.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-slate-900">
                      {t.clientName} — <span className="text-[#6A102E]">{t.company}</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTest(t);
                          setTestForm({
                            clientName: t.clientName,
                            role: t.role,
                            company: t.company,
                            quote: t.quote,
                            outcome: t.outcome || '',
                            published: t.published,
                          });
                          setShowTestModal(true);
                        }}
                        className="text-slate-600 hover:text-slate-900"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsDocument(actor, 'testimonials', t.id, t.clientName);
                          await onRefresh();
                        }}
                        className="text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-500">"{t.quote}"</p>
                </div>
              ))}
            </div>
          </div>

          {/* Blog Posts */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Blog & Articles</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingBlog(null);
                  setBlogForm({
                    title: '',
                    slug: '',
                    category: 'Engineering',
                    excerpt: '',
                    content: '',
                    imageUrl: '',
                    published: true,
                    publishedAt: todayKarachiDate(),
                  });
                  setShowBlogModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> New Article
              </button>
            </div>
            <div className="space-y-3">
              {dataset.blogPosts.map((b) => (
                <div key={b.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">{b.title}</div>
                    <div className="flex items-center gap-2">
                      <span className={b.published ? 'text-emerald-700' : 'text-slate-500'}>
                        {b.published ? 'Live' : 'Draft'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBlog(b);
                          setBlogForm({
                            title: b.title,
                            slug: b.slug,
                            category: b.category,
                            excerpt: b.excerpt,
                            content: b.content,
                            imageUrl: b.imageUrl || '',
                            published: b.published,
                            publishedAt: b.publishedAt || todayKarachiDate(),
                          });
                          setShowBlogModal(true);
                        }}
                        className="text-slate-600 hover:text-slate-900"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsDocument(actor, 'blog_posts', b.id, b.title);
                          await onRefresh();
                        }}
                        className="text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">{b.category} · {b.publishedAt}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: LEGAL & FAQ */}
      {cmsTab === 'legal' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
            <h3 className="font-display text-base font-bold text-slate-900">Policy Pages</h3>
            <div className="grid gap-4 lg:grid-cols-3">
              <div>
                <label className="block text-slate-500 mb-1">Privacy Policy</label>
                <textarea
                  rows={8}
                  value={settingsForm.privacyPolicy || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, privacyPolicy: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Terms & Conditions</label>
                <textarea
                  rows={8}
                  value={settingsForm.termsConditions || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, termsConditions: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Refund Policy</label>
                <textarea
                  rows={8}
                  value={settingsForm.refundPolicy || ''}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, refundPolicy: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">FAQ Items ({faqList.length})</h3>
              <button
                type="button"
                onClick={() =>
                  setSettingsForm((s) => ({
                    ...s,
                    faqItems: [...(s.faqItems || []), { question: '', answer: '' }],
                  }))
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#6A102E]/35 px-3 py-1.5 text-[#6A102E]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Question
              </button>
            </div>
            <div className="space-y-3">
              {faqList.map((fq, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3 grid gap-2 md:grid-cols-2">
                  <input
                    placeholder="Question (English)"
                    value={fq.question}
                    onChange={(e) => {
                      const next = [...faqList];
                      next[idx] = { ...fq, question: e.target.value };
                      setSettingsForm((s) => ({ ...s, faqItems: next }));
                    }}
                    className="rounded border border-slate-200 bg-white px-3 py-1.5 text-slate-900"
                  />
                  <div className="flex gap-2">
                    <input
                      placeholder="Answer (English)"
                      value={fq.answer}
                      onChange={(e) => {
                        const next = [...faqList];
                        next[idx] = { ...fq, answer: e.target.value };
                        setSettingsForm((s) => ({ ...s, faqItems: next }));
                      }}
                      className="flex-1 rounded border border-slate-200 bg-white px-3 py-1.5 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((s) => ({
                          ...s,
                          faqItems: faqList.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-rose-600 px-2"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-5 py-2.5 font-semibold text-white"
              >
                <Save className="h-4 w-4" /> {busy ? 'Saving...' : 'Save Legal & FAQ Pages'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SERVICE MODAL */}
      {showSrvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSaveService} className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">{editingSrv ? 'Edit Service' : 'Add Service'}</h3>
              <button type="button" onClick={() => setShowSrvModal(false)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Service Title *</label>
                <input required value={srvForm.title} onChange={(e) => setSrvForm((f) => ({ ...f, title: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Category *</label>
                <input
                  required
                  list="nexora-service-categories"
                  value={srvForm.category}
                  onChange={(e) => setSrvForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
                <datalist id="nexora-service-categories">
                  <option value="SEO" />
                  <option value="Social Media Marketing" />
                  <option value="Google Ads" />
                  <option value="Facebook Ads" />
                  <option value="Meta Ads" />
                  <option value="Android Development" />
                  <option value="Mobile App Development" />
                  <option value="Website Development" />
                  <option value="Software Development" />
                  <option value="Graphic Designing" />
                  <option value="UI/UX Design" />
                  <option value="E-Commerce Solutions" />
                  <option value="Cloud & DevOps" />
                  <option value="Cybersecurity" />
                  <option value="AI & Automation" />
                  <option value="IT Consulting & Support" />
                </datalist>
              </div>
              <div className="col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Project Contract (USD) *</label>
                  <input type="number" step="0.01" min={0} required value={srvForm.pricePkr} onChange={(e) => setSrvForm((f) => ({ ...f, pricePkr: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Hourly Rate (USD/hr) *</label>
                  <input type="number" step="0.01" min={0} required value={srvForm.hourlyRate} onChange={(e) => setSrvForm((f) => ({ ...f, hourlyRate: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Sort Order</label>
                  <input type="number" value={srvForm.sortOrder} onChange={(e) => setSrvForm((f) => ({ ...f, sortOrder: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Description</label>
              <textarea rows={2} value={srvForm.description} onChange={(e) => setSrvForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="block text-slate-500 mb-1">Service Picture URL (or upload)</label>
                <input value={srvForm.imageUrl} onChange={(e) => setSrvForm((f) => ({ ...f, imageUrl: e.target.value }))} placeholder="/src/assets/images/... or https://..." className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <label className="cursor-pointer mt-5 rounded-lg border border-[#6A102E]/35 px-3 py-2 text-[#6A102E]">
                Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const { dataUrl } = await compressImageToDataUrl(f, 900, 0.78);
                      setSrvForm((s) => ({ ...s, imageUrl: dataUrl }));
                    }
                  }}
                />
              </label>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Showcase / External Link (e.g., https://... or /portfolio)</label>
              <input value={srvForm.showcaseUrl} onChange={(e) => setSrvForm((f) => ({ ...f, showcaseUrl: e.target.value }))} placeholder="https://behance.net/... or /portfolio" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Sub-Services (comma separated)</label>
              <textarea rows={2} value={srvForm.subServicesText} onChange={(e) => setSrvForm((f) => ({ ...f, subServicesText: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={srvForm.available} onChange={(e) => setSrvForm((f) => ({ ...f, available: e.target.checked }))} />
              Available on Public Website
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSrvModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Save Service</button>
            </div>
          </form>
        </div>
      )}

      {/* PORTFOLIO MODAL */}
      {showPfModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSavePortfolio} className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">{editingPf ? 'Edit Portfolio' : 'Add Portfolio'}</h3>
              <button type="button" onClick={() => setShowPfModal(false)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Project Title *</label>
                <input required value={pfForm.title} onChange={(e) => setPfForm((f) => ({ ...f, title: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Category</label>
                <select value={pfForm.category} onChange={(e) => setPfForm((f) => ({ ...f, category: e.target.value as PortfolioProject['category'] }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900">
                  <option value="Graphic Design">Graphic Design</option>
                  <option value="Web Development">Web Development</option>
                  <option value="Software Development">Software Development</option>
                  <option value="SEO & Digital Marketing">SEO & Digital Marketing</option>
                  <option value="Mobile App Development">Mobile App Development</option>
                  <option value="Branding">Branding</option>
                  <option value="UI/UX">UI/UX</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Completion Date</label>
                <input type="date" value={pfForm.completionDate} onChange={(e) => setPfForm((f) => ({ ...f, completionDate: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Project URL</label>
                <input value={pfForm.projectUrl} onChange={(e) => setPfForm((f) => ({ ...f, projectUrl: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Description</label>
              <textarea rows={3} value={pfForm.description} onChange={(e) => setPfForm((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Outcome / Metrics</label>
              <input value={pfForm.metrics} onChange={(e) => setPfForm((f) => ({ ...f, metrics: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="block text-slate-500 mb-1">Image URL (or upload)</label>
                <input value={pfForm.imageUrl} onChange={(e) => setPfForm((f) => ({ ...f, imageUrl: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <label className="cursor-pointer mt-5 rounded-lg border border-[#6A102E]/35 px-3 py-2 text-[#6A102E]">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const { dataUrl } = await compressImageToDataUrl(f, 900, 0.78);
                      setPfForm((p) => ({ ...p, imageUrl: dataUrl }));
                    }
                  }}
                />
              </label>
            </div>
            <div className="flex gap-6 pt-1">
              <label className="flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={pfForm.featured} onChange={(e) => setPfForm((f) => ({ ...f, featured: e.target.checked }))} />
                Featured on Homepage
              </label>
              <label className="flex items-center gap-2 text-slate-700">
                <input type="checkbox" checked={pfForm.published} onChange={(e) => setPfForm((f) => ({ ...f, published: e.target.checked }))} />
                Published
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPfModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Save Project</button>
            </div>
          </form>
        </div>
      )}

      {/* TESTIMONIAL MODAL */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSaveTestimonial} className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Client Testimonial</h3>
              <button type="button" onClick={() => setShowTestModal(false)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <input required placeholder="Client Name *" value={testForm.clientName} onChange={(e) => setTestForm((f) => ({ ...f, clientName: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Role / Title *" value={testForm.role} onChange={(e) => setTestForm((f) => ({ ...f, role: e.target.value }))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              <input required placeholder="Company *" value={testForm.company} onChange={(e) => setTestForm((f) => ({ ...f, company: e.target.value }))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <textarea required rows={3} placeholder="Client Quote *" value={testForm.quote} onChange={(e) => setTestForm((f) => ({ ...f, quote: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <input placeholder="Outcome badge (optional)" value={testForm.outcome} onChange={(e) => setTestForm((f) => ({ ...f, outcome: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={testForm.published} onChange={(e) => setTestForm((f) => ({ ...f, published: e.target.checked }))} />
              Published on Website
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTestModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* BLOG MODAL */}
      {showBlogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleSaveBlog} className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">{editingBlog ? 'Edit Article' : 'New Blog Article'}</h3>
              <button type="button" onClick={() => setShowBlogModal(false)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <input required placeholder="Article Title *" value={blogForm.title} onChange={(e) => setBlogForm((f) => ({ ...f, title: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <div className="grid grid-cols-3 gap-2">
              <input placeholder="Slug (auto if blank)" value={blogForm.slug} onChange={(e) => setBlogForm((f) => ({ ...f, slug: e.target.value }))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              <input required placeholder="Category *" value={blogForm.category} onChange={(e) => setBlogForm((f) => ({ ...f, category: e.target.value }))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              <input type="date" value={blogForm.publishedAt} onChange={(e) => setBlogForm((f) => ({ ...f, publishedAt: e.target.value }))} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <input placeholder="Short Excerpt" value={blogForm.excerpt} onChange={(e) => setBlogForm((f) => ({ ...f, excerpt: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <textarea required rows={6} placeholder="Article Content *" value={blogForm.content} onChange={(e) => setBlogForm((f) => ({ ...f, content: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={blogForm.published} onChange={(e) => setBlogForm((f) => ({ ...f, published: e.target.checked }))} />
              Published on Blog
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBlogModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Save Article</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
