import { formatElapsed } from "@arcadeclub/core/elapsed";
import { friendsTodayBoard } from "@arcadeclub/core/friends";
import { useQuery } from "convex/react";
import { Avatar } from "#/components/profile/Avatar";
import { useMessages } from "#/lib/i18n";
import { api } from "../../../../convex/_generated/api";
import { CARD } from "./parts";

/**
 * Friends' times for a solved daily beside your own checked time, fastest
 * first. The server shows them only once you solved it, and only friends
 * who share.
 */
export function FriendsToday({ date }: { date: string }) {
	const copy = useMessages().profile.friends.today;
	const today = useQuery(api.friends.friendsToday, { date });
	if (!today) return null;
	const { friends, seconds } = today;
	return (
		<section aria-labelledby="friends-today" className={CARD}>
			<h3 id="friends-today" className="m-0 text-[17px] font-bold text-white">
				{copy.title}
			</h3>
			{friends.length === 0 ? (
				<p className="m-0 text-sm text-slate-400">{copy.none}</p>
			) : (
				<ol className="m-0 flex list-none flex-col gap-2 p-0">
					{friendsTodayBoard(friends, seconds).map((row, index) => (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: a ranking redrawn whole
							key={index}
							className="flex items-center gap-3"
						>
							<span className="w-5 text-right text-sm tabular-nums text-slate-400">
								{index + 1}
							</span>
							{row.you ? (
								<span className="size-8" aria-hidden="true" />
							) : (
								<Avatar
									name={row.name}
									avatar={row.avatar}
									hue={row.hue}
									size={32}
								/>
							)}
							<span
								className={`min-w-0 flex-1 truncate ${row.you ? "font-bold text-white" : "text-slate-200"}`}
							>
								{row.you ? copy.you : row.name}
							</span>
							<span className="font-bold tabular-nums text-white">
								{formatElapsed(row.seconds)}
							</span>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}
