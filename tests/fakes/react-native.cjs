// react-native ships Flow source Node cannot run. Tests that only build buttons never render, so this
// answers what the client modules read while they load.
module.exports = {
  Platform: { OS: "web" },
  StyleSheet: { create: (styles) => styles, hairlineWidth: 1 },
  Animated: { View: "Animated.View", createAnimatedComponent: (component) => component },
  Easing: { bezier: () => (value) => value, out: (easing) => easing, inOut: (easing) => easing, ease: (value) => value, cubic: (value) => value },
};
