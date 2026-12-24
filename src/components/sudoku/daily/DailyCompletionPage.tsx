import { dailyCompletion } from "@arcadeclub/core/sudoku-daily-view";
import { Link, Navigate, useRouterState } from "@tanstack/react-router";
import { Check, Copy, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Toast } from "#/components/games/Toast";
import { authPageHref, returnTarget } from "#/lib/auth";
import { authConfig } from "#/lib/auth-config";
import { copyToClipboard } from "#/lib/use-copy-feedback";
import { FriendsToday } from "./FriendsToday";
import {
	CARD,
	DailyPage,
	DailyStrip,
	GREEN,
	LABEL,
	NOTICE,
	NOTICE_ACTION,
	PrimaryButton,
	SECONDARY,
	StreakFlame,
} from "./parts";
import { useDailyCopy, useSudokuDaily } from "./use-sudoku-daily";

/** A solved daily: its result, what it did for the streak, and its share text. */
export function DailyCompletionPage({ date }: { date: string }) {
	const copy = useDailyCopy();
	const { daily } = copy.sudoku;
	const loaded = useSudokuDaily();
	if (!loaded) {
		return (
			<DailyPage title={daily.navTitle}>
				<p className="m-0 text-slate-300">{daily.loading}</p>
			</DailyPage>
		);
	}
	const { history, today, signedIn } = loaded;
	const view = dailyCompletion(copy, history, today, date);
	if (!view) {
		// Not solved, or not a daily at all: the archive is where to pick one.
		return <Navigate to="/sudoku/daily" replace />;
	}
	return (
		<DailyPage title={daily.navTitle}>
			<div className="flex items-center gap-3">
				<span
					className={`flex size-12 shrink-0 items-center justify-center rounded-[14px] ${GREEN}`}
				>
					<Check className="size-6" strokeWidth={2.6} aria-hidden="true" />
				</span>
				<div className="min-w-0">
					<h2 className="m-0 text-2xl font-bold text-white">
						{daily.doneTitle}
					</h2>
					<p className="m-0 text-[15px] text-slate-400">{view.subtitle}</p>
				</div>
			</div>

			<dl className="m-0 grid grid-cols-3 gap-2">
				{view.stats.map(({ label, value }) => (
					<div
						key={label}
						className="rounded-lg border border-slate-600/70 bg-slate-900 p-3"
					>
						<dt className="text-[13px] text-slate-400">{label}</dt>
						<dd className="m-0 text-[22px] font-bold tabular-nums text-white">
							{value}
						</dd>
					</div>
				))}
			</dl>

			{view.streak ? (
				<section aria-label={daily.streakLabel} className={CARD}>
					<div className="flex items-center justify-between gap-2">
						<span className="flex items-center gap-2 text-xl font-bold text-[var(--club-orange)]">
							<StreakFlame />
							{view.streak.label}
						</span>
						{view.streak.newBest ? (
							<span className="rounded-full border border-[var(--club-orange)] px-2.5 py-0.5 text-[13px] font-bold text-[var(--club-orange)]">
								{daily.newBest}
							</span>
						) : (
							<span className="text-sm text-slate-400">
								{view.streak.bestLabel}
							</span>
						)}
					</div>
					<DailyStrip strip={view.streak.strip} />
				</section>
			) : (
				<section aria-label={daily.streakLabel} className={CARD}>
					<span className="flex items-center gap-2 text-[17px] font-bold text-white">
						<span className="text-slate-400">
							<StreakFlame />
						</span>
						{view.staysLabel}
					</span>
					<span className="text-sm leading-snug text-slate-400">
						{daily.archiveNoCount}
					</span>
				</section>
			)}

			{signedIn ? (
				<FriendsToday date={date} seconds={view.seconds} />
			) : (
				<GuestNotice />
			)}

			<ShareText text={view.shareText} />

			<div className="grid grid-cols-2 gap-2">
				<Link to="/sudoku/daily" className={SECONDARY}>
					{daily.archiveTitle}
				</Link>
				<Link to="/sudoku/new" className={SECONDARY}>
					{daily.done}
				</Link>
			</div>
		</DailyPage>
	);
}

function GuestNotice() {
	const { daily } = useDailyCopy().sudoku;
	const here = useRouterState({ select: (state) => state.location.href });
	return (
		<div className={NOTICE}>
			<UserRound
				className="mt-0.5 size-5 shrink-0 text-cyan-300"
				aria-hidden="true"
			/>
			<p className="m-0 min-w-0 flex-1 text-sm leading-snug">
				{daily.guestWeb}
			</p>
			<a
				href={authPageHref(authConfig.paths.signIn, returnTarget(here))}
				className={NOTICE_ACTION}
			>
				{daily.signIn}
			</a>
		</div>
	);
}

const TOAST_MS = 3000;

function ShareText({ text }: { text: string }) {
	const { daily } = useDailyCopy().sudoku;
	// A new object per press, so a second copy shows the toast in full again.
	const [toast, setToast] = useState<{ copied: boolean } | null>(null);
	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast(null), TOAST_MS);
		return () => clearTimeout(timer);
	}, [toast]);
	return (
		<>
			<div className="flex flex-col gap-2">
				<span className={LABEL}>{daily.shareLabel}</span>
				<p className="m-0 whitespace-pre-line rounded-lg bg-slate-800 px-3.5 py-3 text-[15px] leading-normal text-white">
					{text}
				</p>
			</div>
			<PrimaryButton
				onClick={async () => setToast({ copied: await copyToClipboard(text) })}
			>
				<Copy className="size-[18px]" aria-hidden="true" />
				{daily.copy}
			</PrimaryButton>
			<div
				role="status"
				className="pointer-events-none fixed inset-x-0 bottom-8 z-10 flex justify-center px-4"
			>
				{toast ? (
					<Toast tone="info">
						{toast.copied ? daily.copied : daily.copyFailed}
					</Toast>
				) : null}
			</div>
		</>
	);
}
