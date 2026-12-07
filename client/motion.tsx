import { Icon } from "@getpaseo/plugin/client/ui";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";

// The native driver does not exist on web; there Animated runs on the JS thread.
const NATIVE = Platform.OS !== "web";

/** True while the system asks for reduced motion; every animation here then jumps to its end state. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => alive && setReduced(value));
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressProps = Omit<ComponentProps<typeof Pressable>, "style"> & {
  style?: StyleProp<ViewStyle>;
  /** Merged over `style` while the pointer is over the control (web and desktop). */
  hoverStyle?: StyleProp<ViewStyle>;
  /** How far the control sinks while held; 1 turns the press effect off. */
  pressScale?: number;
};

/** A Pressable that sinks with a short spring while held and reacts to hover. */
export function Press({
  style,
  hoverStyle,
  pressScale = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  ...rest
}: PressProps) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [hovered, setHovered] = useState(false);
  const sink = (value: number) => {
    if (reduced || pressScale === 1) return scale.setValue(1);
    Animated.spring(scale, {
      toValue: value,
      speed: 40,
      bounciness: value === 1 ? 8 : 0,
      useNativeDriver: NATIVE,
    }).start();
  };
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        sink(pressScale);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        sink(1);
        onPressOut?.(event);
      }}
      onHoverIn={(event) => {
        setHovered(true);
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        setHovered(false);
        onHoverOut?.(event);
      }}
      style={[style, hovered && !disabled ? hoverStyle : null, { transform: [{ scale }] }]}
    />
  );
}

/** Fades and slides its children in when they first mount. */
export function FadeIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return progress.setValue(1);
    Animated.timing(progress, {
      toValue: 1,
      duration: 220,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start();
  }, [progress, delay, reduced]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  return <Animated.View style={{ opacity: progress, transform: [{ translateY }] }}>{children}</Animated.View>;
}

/** A chevron that turns between open (down) and closed (right). */
export function Chevron({ open, color, size = 14 }: { open: boolean; color: string; size?: number }) {
  const reduced = useReducedMotion();
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    const toValue = open ? 1 : 0;
    if (reduced) return turn.setValue(toValue);
    Animated.timing(turn, { toValue, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();
  }, [open, reduced, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["-90deg", "0deg"] });
  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="ChevronDown" size={size} color={color} />
    </Animated.View>
  );
}

/** A dot with a ring that swells and fades, to draw the eye to something waiting on the user. */
export function PulseDot({ color, size = 7 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return pulse.setValue(0);
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={{
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/** The last value each FlashOnChange id showed, kept across remounts (a row moving to another group remounts). */
const lastSeen = new Map<string, string>();

/**
 * A background that flashes `color` and fades out when `value` differs from the last value shown for `id`,
 * so a thread that moves to another group is easy to spot. The first value seen for an id never flashes.
 */
export function FlashOnChange({
  id,
  value,
  color,
  children,
  style,
}: {
  id: string;
  value: string;
  color: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const previous = lastSeen.get(id);
    lastSeen.set(id, value);
    if (previous === undefined || previous === value || reduced) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [id, value, flash, reduced]);
  return (
    <View style={style}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: -8,
          right: -8,
          bottom: 0,
          borderRadius: 8,
          backgroundColor: color,
          opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] }),
        }}
      />
      {children}
    </View>
  );
}
