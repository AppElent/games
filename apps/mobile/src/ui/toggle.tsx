/**
 * The switch every screen uses. React Native pins the iOS switch to the top of
 * its row, whatever the row's `alignItems`; this one centres it.
 */
import { StyleSheet, Switch, type SwitchProps } from "react-native";

export function Toggle({ style, ...props }: SwitchProps) {
	return <Switch {...props} style={[styles.centred, style]} />;
}

const styles = StyleSheet.create({
	centred: { alignSelf: "center" },
});
