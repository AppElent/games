import { createFileRoute } from "@tanstack/react-router";
import { RequireSignedIn } from "#/components/RequireSignedIn";
import { ProfilePanel } from "#/lib/auth";
import { pageHead } from "#/lib/page-title";
import { DeleteAccount } from "../components/account/DeleteAccount";
import { ExportData } from "../components/account/ExportData";
import { ManageAccount } from "../components/account/ManageAccount";
import { ReportProblem } from "../components/ReportProblem";
import { WhatsNewLink } from "../components/whats-new/WhatsNewLink";

export const Route = createFileRoute("/account")({
	component: AccountPage,
	head: ({ matches }) => pageHead(matches, (m) => m.common.pageTitles.account),
});

function AccountPage() {
	return (
		<RequireSignedIn>
			<main className="club-wrap py-10">
				<ProfilePanel />
				<ManageAccount />
				<ExportData />
				<WhatsNewLink />
				<ReportProblem />
				<DeleteAccount />
			</main>
		</RequireSignedIn>
	);
}
