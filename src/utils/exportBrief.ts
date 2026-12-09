import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import type {
  ClientProposalDraft,
  DeveloperHandoffPackage,
  FullProject,
} from '../types/briefready';

function sanitizeFilename(name: string): string {
  return (name || 'briefready-project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'briefready-project';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportGenericPdf(title: string, subtitle: string, sections: Array<{ heading: string; body: string }>, filename: string): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(title, maxWidth) as string[];
  for (const line of titleLines) {
    ensureSpace(22);
    doc.text(line, margin, y);
    y += 22;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 100, 115);
  const subLines = doc.splitTextToSize(subtitle, maxWidth) as string[];
  for (const line of subLines) {
    ensureSpace(14);
    doc.text(line, margin, y);
    y += 14;
  }
  y += 14;
  doc.setTextColor(15, 23, 42);

  for (const sec of sections) {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(sec.heading, margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const wrapped = doc.splitTextToSize(sec.body || 'To be confirmed', maxWidth) as string[];
    for (const line of wrapped) {
      ensureSpace(14);
      doc.text(line, margin, y);
      y += 14;
    }
    y += 12;
  }

  doc.save(filename);
}

async function exportGenericDocx(
  title: string,
  subtitle: string,
  sections: Array<{ heading: string; body: string }>,
  filename: string
): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
    new Paragraph({
      children: [new TextRun({ text: subtitle, color: '64748B', size: 20 })],
      spacing: { after: 300 },
    }),
  ];

  for (const sec of sections) {
    children.push(
      new Paragraph({
        text: sec.heading,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 100 },
      })
    );
    const lines = (sec.body || 'To be confirmed').split('\n');
    for (const line of lines) {
      children.push(new Paragraph({ text: line, spacing: { after: 80 } }));
    }
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, filename);
}

export function buildBriefMarkdown(project: FullProject): string {
  const { state } = project;
  const sortedSections = [...state.briefSections].sort((a, b) => a.order - b.order);
  const lines: string[] = [
    `# ${project.title}`,
    `Category: ${project.category} | Version: v${project.current_version} | Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    `Updated: ${new Date(project.updated_at).toLocaleString()}`,
    '',
  ];

  for (const sec of sortedSections) {
    lines.push(`## ${sec.title}`);
    lines.push(sec.content || 'To be confirmed');
    if (sec.notes?.trim()) {
      lines.push('', `> Note: ${sec.notes.trim()}`);
    }
    lines.push('');
  }

  if (state.deliverables.length > 0) {
    lines.push('## Deliverables Checklist');
    for (const d of state.deliverables) {
      lines.push(`- [${d.status}] **${d.name}** (${d.requirementId}) — ${d.description}`);
    }
    lines.push('');
  }

  if (project.approvals.length > 0) {
    lines.push('## Recorded Approval History');
    for (const a of project.approvals) {
      lines.push(`- v${a.version_number} | ${a.status} by ${a.approving_party} (${a.role}) on ${new Date(a.created_at).toLocaleString()}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function buildBriefPlainText(project: FullProject): string {
  const { state } = project;
  const sortedSections = [...state.briefSections].sort((a, b) => a.order - b.order);
  const lines: string[] = [
    `${project.title.toUpperCase()}`,
    `Category: ${project.category} | Version: v${project.current_version} | Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    `Updated: ${new Date(project.updated_at).toLocaleString()}`,
    '='.repeat(64),
    '',
  ];

  for (const sec of sortedSections) {
    lines.push(sec.title.toUpperCase());
    lines.push('-'.repeat(Math.min(50, sec.title.length)));
    lines.push(sec.content || 'To be confirmed');
    if (sec.notes?.trim()) {
      lines.push(`Note: ${sec.notes.trim()}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function exportBriefMarkdown(project: FullProject): void {
  const md = buildBriefMarkdown(project);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(project.title)}-v${project.current_version}.md`);
}

export function exportBriefTxt(project: FullProject): void {
  const txt = buildBriefPlainText(project);
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(project.title)}-v${project.current_version}.txt`);
}

export function exportBriefPdf(project: FullProject): void {
  const sortedSections = [...project.state.briefSections].sort((a, b) => a.order - b.order);
  const sections = sortedSections.map((s) => ({
    heading: s.title,
    body: `${s.content || 'To be confirmed'}${s.notes?.trim() ? `\nNote: ${s.notes.trim()}` : ''}`,
  }));
  if (project.approvals.length > 0) {
    sections.push({
      heading: 'Recorded Approval History',
      body: project.approvals
        .map(
          (a) =>
            `v${a.version_number} - ${a.status} by ${a.approving_party} (${a.role}) on ${new Date(a.created_at).toLocaleDateString()}`
        )
        .join('\n'),
    });
  }
  exportGenericPdf(
    project.title,
    `Category: ${project.category}  |  Version: v${project.current_version}  |  Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    sections,
    `${sanitizeFilename(project.title)}-v${project.current_version}.pdf`
  );
}

export async function exportBriefDocx(project: FullProject): Promise<void> {
  const sortedSections = [...project.state.briefSections].sort((a, b) => a.order - b.order);
  const sections = sortedSections.map((s) => ({
    heading: s.title,
    body: `${s.content || 'To be confirmed'}${s.notes?.trim() ? `\nNote: ${s.notes.trim()}` : ''}`,
  }));
  if (project.approvals.length > 0) {
    sections.push({
      heading: 'Recorded Approval History',
      body: project.approvals
        .map(
          (a) =>
            `v${a.version_number} — ${a.status} by ${a.approving_party} (${a.role}) on ${new Date(a.created_at).toLocaleString()}`
        )
        .join('\n'),
    });
  }
  await exportGenericDocx(
    project.title,
    `Category: ${project.category}  |  Version: v${project.current_version}  |  Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    sections,
    `${sanitizeFilename(project.title)}-v${project.current_version}.docx`
  );
}

// =============================================================================
// CLIENT PROPOSAL EXPORTS
// =============================================================================
function proposalToSections(proposal: ClientProposalDraft): Array<{ heading: string; body: string }> {
  const fmtList = (items: string[]) => (items.length > 0 ? items.map((x) => `- ${x}`).join('\n') : 'To be confirmed');
  return [
    { heading: '1. Project Understanding', body: proposal.understanding || 'To be confirmed' },
    { heading: '2. Proposed Confirmed Scope', body: proposal.proposedScope || 'To be confirmed' },
    { heading: '3. Deliverables', body: fmtList(proposal.deliverables) },
    { heading: '4. Suggested Milestones', body: fmtList(proposal.suggestedMilestones) },
    { heading: '5. Client Responsibilities', body: fmtList(proposal.clientResponsibilities) },
    { heading: '6. Explicit Exclusions', body: fmtList(proposal.exclusions) },
    { heading: '7. Open Assumptions (Unconfirmed)', body: fmtList(proposal.assumptions) },
    { heading: '8. Pending Client Decisions', body: fmtList(proposal.pendingDecisions) },
    { heading: '9. Approval Requirements', body: proposal.approvalRequirements || 'Client sign-off required prior to build.' },
  ];
}

export function buildProposalMarkdown(project: FullProject, proposal: ClientProposalDraft): string {
  const sections = proposalToSections(proposal);
  return [
    `# Client Proposal — ${project.title}`,
    `Category: ${project.category} | Version: v${project.current_version} | Updated: ${new Date(proposal.updatedAt).toLocaleString()}`,
    '',
    ...sections.flatMap((s) => [`## ${s.heading}`, s.body, '']),
  ].join('\n');
}

export function exportProposalMarkdown(project: FullProject, proposal: ClientProposalDraft): void {
  const md = buildProposalMarkdown(project, proposal);
  triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${sanitizeFilename(project.title)}-proposal.md`);
}

export function exportProposalTxt(project: FullProject, proposal: ClientProposalDraft): void {
  const sections = proposalToSections(proposal);
  const txt = [
    `CLIENT PROPOSAL — ${project.title.toUpperCase()}`,
    `Category: ${project.category} | Version: v${project.current_version}`,
    '='.repeat(64),
    '',
    ...sections.flatMap((s) => [s.heading.toUpperCase(), '-'.repeat(40), s.body, '']),
  ].join('\n');
  triggerBlobDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${sanitizeFilename(project.title)}-proposal.txt`);
}

export function exportProposalPdf(project: FullProject, proposal: ClientProposalDraft): void {
  exportGenericPdf(
    `Client Proposal — ${project.title}`,
    `Category: ${project.category}  |  Version: v${project.current_version}  |  Updated: ${new Date(proposal.updatedAt).toLocaleDateString()}`,
    proposalToSections(proposal),
    `${sanitizeFilename(project.title)}-proposal.pdf`
  );
}

export async function exportProposalDocx(project: FullProject, proposal: ClientProposalDraft): Promise<void> {
  await exportGenericDocx(
    `Client Proposal — ${project.title}`,
    `Category: ${project.category}  |  Version: v${project.current_version}`,
    proposalToSections(proposal),
    `${sanitizeFilename(project.title)}-proposal.docx`
  );
}

// =============================================================================
// DEVELOPER HANDOFF PACKAGE EXPORTS
// =============================================================================
function handoffToSections(pkg: DeveloperHandoffPackage): Array<{ heading: string; body: string }> {
  const fmtList = (items: string[], fallback = 'None') =>
    items.length > 0 ? items.map((x) => `- ${x}`).join('\n') : fallback;
  return [
    { heading: '1. Project Overview', body: pkg.overview },
    { heading: '2. Unconfirmed Item Warnings (Do Not Assume)', body: fmtList(pkg.unconfirmedWarnings, 'No unconfirmed warnings recorded.') },
    { heading: '3. Confirmed Requirements', body: fmtList(pkg.confirmedRequirements, 'No confirmed requirements yet.') },
    { heading: '4. Deliverables', body: fmtList(pkg.deliverables, 'No confirmed deliverables yet.') },
    { heading: '5. Scope Boundaries & Exclusions', body: fmtList(pkg.scopeBoundaries) },
    { heading: '6. Technical Considerations', body: fmtList(pkg.technicalConsiderations) },
    { heading: '7. Dependencies', body: fmtList(pkg.dependencies) },
    { heading: '8. Missing Information', body: fmtList(pkg.missingInformation) },
    { heading: '9. Unresolved Decisions', body: fmtList(pkg.unresolvedDecisions) },
    { heading: '10. Acceptance Criteria', body: fmtList(pkg.acceptanceCriteria) },
    { heading: '11. Recommended Next Steps', body: fmtList(pkg.recommendedNextSteps) },
  ];
}

export function buildHandoffMarkdown(project: FullProject, pkg: DeveloperHandoffPackage): string {
  const sections = handoffToSections(pkg);
  return [
    `# Developer Handoff Package — ${project.title}`,
    `Generated: ${new Date(pkg.generatedAt).toLocaleString()} | Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    '',
    ...sections.flatMap((s) => [`## ${s.heading}`, s.body, '']),
  ].join('\n');
}

export function exportHandoffMarkdown(project: FullProject, pkg: DeveloperHandoffPackage): void {
  const md = buildHandoffMarkdown(project, pkg);
  triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${sanitizeFilename(project.title)}-handoff.md`);
}

export function exportHandoffTxt(project: FullProject, pkg: DeveloperHandoffPackage): void {
  const sections = handoffToSections(pkg);
  const txt = [
    `DEVELOPER HANDOFF PACKAGE — ${project.title.toUpperCase()}`,
    `Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    '='.repeat(64),
    '',
    ...sections.flatMap((s) => [s.heading.toUpperCase(), '-'.repeat(40), s.body, '']),
  ].join('\n');
  triggerBlobDownload(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${sanitizeFilename(project.title)}-handoff.txt`);
}

export function exportHandoffPdf(project: FullProject, pkg: DeveloperHandoffPackage): void {
  exportGenericPdf(
    `Developer Handoff — ${project.title}`,
    `Generated: ${new Date(pkg.generatedAt).toLocaleDateString()}  |  Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    handoffToSections(pkg),
    `${sanitizeFilename(project.title)}-handoff.pdf`
  );
}

export async function exportHandoffDocx(project: FullProject, pkg: DeveloperHandoffPackage): Promise<void> {
  await exportGenericDocx(
    `Developer Handoff — ${project.title}`,
    `Readiness: ${project.readiness.status} (${project.readiness.score?.score ?? 0}/100)`,
    handoffToSections(pkg),
    `${sanitizeFilename(project.title)}-handoff.docx`
  );
}
