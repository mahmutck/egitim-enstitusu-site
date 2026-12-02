import type { LegalSection } from "./legal";

export default function LegalText({ sections }: { sections: LegalSection[] }) {
  return (
    <div className="legal-text">
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </section>
      ))}
    </div>
  );
}
