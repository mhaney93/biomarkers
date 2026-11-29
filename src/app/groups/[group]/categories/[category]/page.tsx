import { notFound } from "next/navigation";
import { BiomarkerCard } from "@/components/biomarker-card";
import { AddBiomarkerDialog } from "@/components/add-biomarker-dialog";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { RenameCategoryDialog } from "@/components/rename-category-dialog";
import { UnlockDialog } from "@/components/unlock-dialog";
import { TermsKey, biomarkerTexts } from "@/components/terms-key";
import { getBiomarkersWithLatest, getMaxDeltaPercent } from "@/lib/biomarkers";
import { isAuthed } from "@/lib/auth";
import { RecoveryCard } from "@/components/recovery-card";
import { loadNightly } from "@/lib/nightly";
import { CATEGORY as SLEEP_CATEGORY } from "@/lib/sleep";

export const dynamic = "force-dynamic";

export default async function GroupCategoryPage({
  params,
}: {
  params: Promise<{ group: string; category: string }>;
}) {
  const { group: groupEncoded, category: categoryEncoded } = await params;
  const group = decodeURIComponent(groupEncoded);
  const category = decodeURIComponent(categoryEncoded);

  const [data, authed, nightly] = await Promise.all([
    getBiomarkersWithLatest(),
    isAuthed(),
    category === SLEEP_CATEGORY ? loadNightly() : null,
  ]);
  const items = data.filter((b) => b.group === group && b.category === category);
  const maxPercent = getMaxDeltaPercent(data);

  if (items.length === 0) notFound();
  const recovery = nightly?.recovery ?? null;

  return (
    <div className="mx-auto max-w-[100rem] px-6 py-10">
      <Breadcrumbs
        trail={[
          { label: group, href: `/groups/${encodeURIComponent(group)}` },
          { label: category },
        ]}
      />

      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{category}</h1>
          {authed && <RenameCategoryDialog category={category} group={group} />}
        </div>
        {authed ? (
          <AddBiomarkerDialog defaultCategory={category} defaultGroup={group} />
        ) : (
          <UnlockDialog />
        )}
      </div>

      {recovery && <RecoveryCard recovery={recovery} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {items.map((b) => (
          <BiomarkerCard key={b.id} b={b} showCategory={false} maxPercent={maxPercent} />
        ))}
      </div>

      <TermsKey texts={biomarkerTexts(items, recovery ? ["Daily recovery", "Your normal"] : [])} />
    </div>
  );
}
