import { redirect } from "next/navigation";

// El panel del piloto vive ahora en "Mi panel" (pestaña Pilotar).
export default function PilotPage() {
  redirect("/me");
}
