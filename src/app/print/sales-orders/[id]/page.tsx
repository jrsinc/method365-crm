import { OrderDocument } from "../../order-doc";

export const metadata = { title: "Sales order" };

export default async function Print({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDocument kind="sales-orders" id={id} />;
}
