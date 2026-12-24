import { auth } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
const handler = (req: Request) => auth().handler(req);
export { handler as GET, handler as POST };
