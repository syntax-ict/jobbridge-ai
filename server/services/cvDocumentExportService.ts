import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import PDFDocument from 'pdfkit';
import { EDUCATION_CATEGORIES } from '../../src/shared/constants.ts';
import type { TailoredDocumentExportRequestInput } from '../../src/shared/schemas.ts';

function sanitizeFilePart(value: string): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || 'Document';
}

export function buildExportFileName(input: TailoredDocumentExportRequestInput): string {
  const namePart = sanitizeFilePart(input.cv.header.fullName);
  const rolePart = sanitizeFilePart(input.jobTitle);
  const employerPart = sanitizeFilePart(input.employerName);
  const kindPart =
    input.documentKind === 'cv'
      ? 'CV'
      : input.documentKind === 'cover_letter'
        ? 'Cover_Letter'
        : 'CV_and_Cover_Letter';
  return `${namePart}_${kindPart}_${employerPart}_${rolePart}.${input.format}`;
}

function educationLabel(category: string): string {
  return EDUCATION_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

function sectionHeadingDocx(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 80 },
    border: {
      bottom: {
        color: 'CBD5E1',
        space: 4,
        style: BorderStyle.SINGLE,
        size: 6,
      },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 22,
        color: '0F172A',
        font: 'Calibri',
      }),
    ],
  });
}

function bodyParagraphDocx(text: string, options?: { bold?: boolean; color?: string; after?: number }): Paragraph {
  return new Paragraph({
    spacing: { after: options?.after ?? 90, line: 276 },
    children: [
      new TextRun({
        text,
        bold: options?.bold ?? false,
        size: 21,
        color: options?.color ?? '1E293B',
        font: 'Calibri',
      }),
    ],
  });
}

function bulletParagraphDocx(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 60, line: 260 },
    children: [
      new TextRun({
        text,
        size: 21,
        color: '1E293B',
        font: 'Calibri',
      }),
    ],
  });
}

function buildCvDocxParagraphs(input: TailoredDocumentExportRequestInput): Paragraph[] {
  const { cv } = input;
  const paragraphs: Paragraph[] = [];

  // Header
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: cv.header.fullName,
          bold: true,
          size: 34,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    })
  );

  paragraphs.push(
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: cv.header.targetTitle,
          bold: true,
          size: 23,
          color: '047857',
          font: 'Calibri',
        }),
      ],
    })
  );

  const contactParts = [
    cv.header.location,
    cv.header.phoneNumber,
    cv.header.email,
    `Nationality: ${cv.header.nationality}`,
    cv.header.workAuthorizationLabel,
    ...(cv.header.portfolioUrl ? [cv.header.portfolioUrl] : []),
  ];

  paragraphs.push(
    new Paragraph({
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: contactParts.join('  |  '),
          size: 19,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    })
  );

  // 1. Professional Summary
  paragraphs.push(sectionHeadingDocx('Professional Summary'));
  paragraphs.push(bodyParagraphDocx(cv.professionalSummary));

  // 2. Core Competencies
  if (cv.coreCompetencies.length > 0) {
    paragraphs.push(sectionHeadingDocx('Core Competencies'));
    paragraphs.push(bodyParagraphDocx(cv.coreCompetencies.join('  •  ')));
  }

  // 3. Work Experience
  paragraphs.push(sectionHeadingDocx('Work Experience'));
  if (cv.workExperience.length === 0) {
    paragraphs.push(bodyParagraphDocx('No formal prior employment entries listed.'));
  } else {
    for (const exp of cv.workExperience) {
      const dateStr = `${exp.startDate} – ${exp.isCurrent ? 'Present' : exp.endDate || 'N/A'}`;
      paragraphs.push(
        new Paragraph({
          spacing: { before: 120, after: 30 },
          children: [
            new TextRun({
              text: `${exp.jobTitle} — ${exp.employer}`,
              bold: true,
              size: 22,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        })
      );
      paragraphs.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `${exp.location}  |  ${dateStr}`,
              italics: true,
              size: 19,
              color: '475569',
              font: 'Calibri',
            }),
          ],
        })
      );
      for (const bullet of exp.bulletPoints) {
        paragraphs.push(bulletParagraphDocx(bullet));
      }
    }
  }

  // 4. Professional Achievements
  if (cv.professionalAchievements.length > 0) {
    paragraphs.push(sectionHeadingDocx('Professional Achievements'));
    for (const ach of cv.professionalAchievements) {
      paragraphs.push(bulletParagraphDocx(ach));
    }
  }

  // 5. Education
  paragraphs.push(sectionHeadingDocx('Education'));
  if (cv.education.length === 0) {
    paragraphs.push(
      bodyParagraphDocx('Practical / trade career pathway; no formal academic degrees recorded.')
    );
  } else {
    for (const edu of cv.education) {
      const eduDates = edu.graduationDate
        ? `${edu.startDate} – ${edu.graduationDate}`
        : edu.startDate;
      paragraphs.push(
        new Paragraph({
          spacing: { before: 80, after: 30 },
          children: [
            new TextRun({
              text: `${edu.qualification} (${educationLabel(edu.educationCategory)})`,
              bold: true,
              size: 21,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        })
      );
      paragraphs.push(
        bodyParagraphDocx(
          `${edu.institution} · Field: ${edu.fieldOfStudy} · ${eduDates} · Status: ${edu.completionStatus}`,
          { color: '475569', after: 70 }
        )
      );
    }
  }

  // 6. Technical Skills
  if (cv.technicalSkills.length > 0) {
    paragraphs.push(sectionHeadingDocx('Technical Skills'));
    paragraphs.push(bodyParagraphDocx(cv.technicalSkills.join(', ')));
  }

  // 7. Certifications
  if (cv.certifications.length > 0) {
    paragraphs.push(sectionHeadingDocx('Certifications'));
    for (const cert of cv.certifications) {
      paragraphs.push(
        bulletParagraphDocx(
          cert.issuingBody ? `${cert.name} (${cert.issuingBody})` : cert.name
        )
      );
    }
  }

  // 8. Languages
  if (cv.languages.length > 0) {
    paragraphs.push(sectionHeadingDocx('Languages'));
    paragraphs.push(
      bodyParagraphDocx(
        cv.languages.map((l) => `${l.language} (${l.proficiency})`).join('  •  ')
      )
    );
  }

  // 9. Projects (where relevant)
  if (cv.projects.length > 0) {
    paragraphs.push(sectionHeadingDocx('Relevant Projects & Portfolio'));
    for (const proj of cv.projects) {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 80, after: 30 },
          children: [
            new TextRun({
              text: proj.role ? `${proj.title} — ${proj.role}` : proj.title,
              bold: true,
              size: 21,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        })
      );
      paragraphs.push(bodyParagraphDocx(proj.description, { after: 40 }));
      if (proj.technologies.length > 0) {
        paragraphs.push(
          bodyParagraphDocx(`Technologies: ${proj.technologies.join(', ')}`, {
            color: '475569',
            after: 60,
          })
        );
      }
    }
  }

  return paragraphs;
}

function buildCoverLetterDocxParagraphs(input: TailoredDocumentExportRequestInput): Paragraph[] {
  const { cv, coverLetter } = input;
  const paragraphs: Paragraph[] = [];

  paragraphs.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: cv.header.fullName,
          bold: true,
          size: 30,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    })
  );

  paragraphs.push(
    bodyParagraphDocx(
      `${cv.header.location}  |  ${cv.header.phoneNumber}  |  ${cv.header.email}`,
      { color: '475569', after: 180 }
    )
  );

  paragraphs.push(bodyParagraphDocx(coverLetter.recipientLine, { bold: true, after: 80 }));
  paragraphs.push(bodyParagraphDocx(`Subject: ${coverLetter.subjectLine}`, { bold: true, after: 160 }));
  paragraphs.push(bodyParagraphDocx(coverLetter.salutation, { after: 120 }));
  paragraphs.push(bodyParagraphDocx(coverLetter.openingParagraph, { after: 120 }));

  for (const para of coverLetter.bodyParagraphs) {
    paragraphs.push(bodyParagraphDocx(para, { after: 120 }));
  }

  paragraphs.push(bodyParagraphDocx(coverLetter.closingParagraph, { after: 160 }));
  paragraphs.push(bodyParagraphDocx(coverLetter.signOff, { after: 60 }));
  paragraphs.push(bodyParagraphDocx(coverLetter.signatureName, { bold: true, after: 60 }));

  return paragraphs;
}

export async function generateTailoredDocxBuffer(
  input: TailoredDocumentExportRequestInput
): Promise<Buffer> {
  const children: Paragraph[] = [];

  if (input.documentKind === 'cv') {
    children.push(...buildCvDocxParagraphs(input));
  } else if (input.documentKind === 'cover_letter') {
    children.push(...buildCoverLetterDocxParagraphs(input));
  } else {
    children.push(...buildCvDocxParagraphs(input));
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(...buildCoverLetterDocxParagraphs(input));
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 900,
              right: 900,
              bottom: 900,
              left: 900,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

function ensurePdfSpace(doc: PDFKit.PDFDocument, requiredPoints = 55) {
  const bottomLimit = doc.page.height - doc.page.margins.bottom;
  if (doc.y + requiredPoints > bottomLimit) {
    doc.addPage();
  }
}

function renderPdfSectionHeading(doc: PDFKit.PDFDocument, title: string) {
  ensurePdfSpace(doc, 75);
  doc.moveDown(0.5);
  doc
    .font('Helvetica-Bold')
    .fontSize(10.5)
    .fillColor('#0f172a')
    .text(title.toUpperCase());
  const y = doc.y + 2;
  doc
    .strokeColor('#cbd5e1')
    .lineWidth(0.75)
    .moveTo(doc.page.margins.left, y)
    .lineTo(doc.page.width - doc.page.margins.right, y)
    .stroke();
  doc.moveDown(0.4);
}

function renderCvPdfContent(doc: PDFKit.PDFDocument, input: TailoredDocumentExportRequestInput) {
  const { cv } = input;

  doc.font('Helvetica-Bold').fontSize(18).fillColor('#0f172a').text(cv.header.fullName);
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#047857').text(cv.header.targetTitle);

  const contactLine = [
    cv.header.location,
    cv.header.phoneNumber,
    cv.header.email,
    `Nationality: ${cv.header.nationality}`,
    cv.header.workAuthorizationLabel,
    ...(cv.header.portfolioUrl ? [cv.header.portfolioUrl] : []),
  ].join('  |  ');

  doc.moveDown(0.25);
  doc.font('Helvetica').fontSize(9).fillColor('#475569').text(contactLine);

  // 1. Professional Summary
  renderPdfSectionHeading(doc, 'Professional Summary');
  doc.font('Helvetica').fontSize(10).fillColor('#1e293b').text(cv.professionalSummary, {
    lineGap: 2,
  });

  // 2. Core Competencies
  if (cv.coreCompetencies.length > 0) {
    renderPdfSectionHeading(doc, 'Core Competencies');
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#1e293b')
      .text(cv.coreCompetencies.join('  •  '), { lineGap: 2 });
  }

  // 3. Work Experience
  renderPdfSectionHeading(doc, 'Work Experience');
  if (cv.workExperience.length === 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#475569').text('No formal prior employment listed.');
  } else {
    for (const exp of cv.workExperience) {
      ensurePdfSpace(doc, 80);
      const dateStr = `${exp.startDate} – ${exp.isCurrent ? 'Present' : exp.endDate || 'N/A'}`;
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text(`${exp.jobTitle} — ${exp.employer}`);
      doc
        .font('Helvetica-Oblique')
        .fontSize(9)
        .fillColor('#475569')
        .text(`${exp.location}  |  ${dateStr}`);
      doc.moveDown(0.2);
      for (const bullet of exp.bulletPoints) {
        ensurePdfSpace(doc, 28);
        doc
          .font('Helvetica')
          .fontSize(9.8)
          .fillColor('#1e293b')
          .text(`•  ${bullet}`, { indent: 8, lineGap: 1.5 });
      }
      doc.moveDown(0.35);
    }
  }

  // 4. Professional Achievements
  if (cv.professionalAchievements.length > 0) {
    renderPdfSectionHeading(doc, 'Professional Achievements');
    for (const ach of cv.professionalAchievements) {
      ensurePdfSpace(doc, 28);
      doc
        .font('Helvetica')
        .fontSize(9.8)
        .fillColor('#1e293b')
        .text(`•  ${ach}`, { indent: 8, lineGap: 1.5 });
    }
  }

  // 5. Education
  renderPdfSectionHeading(doc, 'Education');
  if (cv.education.length === 0) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#475569')
      .text('Practical / trade career pathway; no formal academic degrees recorded.');
  } else {
    for (const edu of cv.education) {
      ensurePdfSpace(doc, 65);
      const eduDates = edu.graduationDate
        ? `${edu.startDate} – ${edu.graduationDate}`
        : edu.startDate;
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#0f172a')
        .text(`${edu.qualification} (${educationLabel(edu.educationCategory)})`);
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#475569')
        .text(`${edu.institution} · ${edu.fieldOfStudy} · ${eduDates} · ${edu.completionStatus}`);
      doc.moveDown(0.25);
    }
  }

  // 6. Technical Skills
  if (cv.technicalSkills.length > 0) {
    renderPdfSectionHeading(doc, 'Technical Skills');
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#1e293b')
      .text(cv.technicalSkills.join(', '), { lineGap: 2 });
  }

  // 7. Certifications
  if (cv.certifications.length > 0) {
    renderPdfSectionHeading(doc, 'Certifications');
    for (const cert of cv.certifications) {
      ensurePdfSpace(doc, 26);
      const label = cert.issuingBody ? `${cert.name} (${cert.issuingBody})` : cert.name;
      doc.font('Helvetica').fontSize(9.8).fillColor('#1e293b').text(`•  ${label}`, { indent: 8 });
    }
  }

  // 8. Languages
  if (cv.languages.length > 0) {
    renderPdfSectionHeading(doc, 'Languages');
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#1e293b')
      .text(cv.languages.map((l) => `${l.language} (${l.proficiency})`).join('  •  '));
  }

  // 9. Projects
  if (cv.projects.length > 0) {
    renderPdfSectionHeading(doc, 'Relevant Projects & Portfolio');
    for (const proj of cv.projects) {
      ensurePdfSpace(doc, 75);
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#0f172a')
        .text(proj.role ? `${proj.title} — ${proj.role}` : proj.title);
      doc.font('Helvetica').fontSize(9.8).fillColor('#1e293b').text(proj.description);
      if (proj.technologies.length > 0) {
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor('#475569')
          .text(`Technologies: ${proj.technologies.join(', ')}`);
      }
      doc.moveDown(0.25);
    }
  }
}

function renderCoverLetterPdfContent(
  doc: PDFKit.PDFDocument,
  input: TailoredDocumentExportRequestInput
) {
  const { cv, coverLetter } = input;
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#0f172a').text(cv.header.fullName);
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(`${cv.header.location}  |  ${cv.header.phoneNumber}  |  ${cv.header.email}`);

  doc.moveDown(1.1);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(coverLetter.recipientLine);
  doc.moveDown(0.4);
  doc
    .font('Helvetica-Bold')
    .fontSize(10.5)
    .fillColor('#0f172a')
    .text(`Subject: ${coverLetter.subjectLine}`);

  doc.moveDown(0.9);
  doc.font('Helvetica').fontSize(10.5).fillColor('#1e293b').text(coverLetter.salutation);
  doc.moveDown(0.6);
  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor('#1e293b')
    .text(coverLetter.openingParagraph, { lineGap: 2.5 });

  for (const para of coverLetter.bodyParagraphs) {
    ensurePdfSpace(doc, 60);
    doc.moveDown(0.7);
    doc.font('Helvetica').fontSize(10.5).fillColor('#1e293b').text(para, { lineGap: 2.5 });
  }

  ensurePdfSpace(doc, 60);
  doc.moveDown(0.7);
  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor('#1e293b')
    .text(coverLetter.closingParagraph, { lineGap: 2.5 });

  ensurePdfSpace(doc, 55);
  doc.moveDown(1.0);
  doc.font('Helvetica').fontSize(10.5).fillColor('#1e293b').text(coverLetter.signOff);
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(coverLetter.signatureName);
}

export function generateTailoredPdfBuffer(
  input: TailoredDocumentExportRequestInput
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: `${input.cv.header.fullName} - ${input.jobTitle}`,
        Author: input.cv.header.fullName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    if (input.documentKind === 'cv') {
      renderCvPdfContent(doc, input);
    } else if (input.documentKind === 'cover_letter') {
      renderCoverLetterPdfContent(doc, input);
    } else {
      renderCvPdfContent(doc, input);
      doc.addPage();
      renderCoverLetterPdfContent(doc, input);
    }

    doc.end();
  });
}
