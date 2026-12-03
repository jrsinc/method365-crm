import { requireUser } from "@/lib/auth/dal";
import { RESOURCES } from "@/lib/resources";
import { getRecord } from "@/lib/records";
import { get } from "@/lib/db";
import { GOODS_SQL } from "@/lib/goods";
import { str, type SP } from "@/lib/page-helpers";
import { PopupResult, type SavedProduct } from "@/components/new-product-dialog";

/** After the pop-up's New product form: hand the new product (or "cancelled") back to the page that opened the pop-up. */
export default async function ProductSaved({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const id = str(sp, "id");
  const product = id && getRecord(RESOURCES.catalogue, user, id)
    ? get<SavedProduct>(`SELECT p.id, p.name, p.number, p.sku, p.status, p.active, p.unit_price, p.unit_cost, ${GOODS_SQL} FROM products p WHERE p.id = ?`, id) ?? null
    : null;
  const denied = !!str(sp, "denied");
  return (
    <>
      <PopupResult product={product} />
      <p className="py-10 text-center text-ink-2">{product ? `${product.name} was created.` : denied ? "You don't have permission to add products." : "Closing…"}</p>
    </>
  );
}
