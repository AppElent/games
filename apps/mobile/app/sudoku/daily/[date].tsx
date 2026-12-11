import { useLocalSearchParams } from "expo-router";
import { DailyCompletionScreen } from "../../../src/features/sudoku/daily/daily-completion-screen";

export default function DailyCompletionRoute() {
	const { date } = useLocalSearchParams<{ date: string }>();
	return <DailyCompletionScreen date={date} />;
}
