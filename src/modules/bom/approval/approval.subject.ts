/** What is being approved: a BOM or a BOM template. Both share the same approval engine. */
export type SubjectType = "BOM" | "TEMPLATE";

export interface Subject {
  type: SubjectType;
  id: string;
}

export interface NamedSubject extends Subject {
  name: string;
}

/** The column of BomApproval that points at the subject. */
export const subjectKey = (subject: Subject) => (subject.type === "BOM" ? { projectId: subject.id } : { templateId: subject.id });

export const noun = (subject: Subject) => (subject.type === "BOM" ? "BOM" : "BOM template");
