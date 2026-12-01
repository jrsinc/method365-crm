import { OrderDocument } from "../../order-doc";

export const metadata = { title: "Purchase order" };

export default async function Print({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDocument kind="purchase-orders" id={id} />;
}
