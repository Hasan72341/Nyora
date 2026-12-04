import React, { useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  View,
  type GestureResponderEvent,
} from "react-native";
import { Words } from "./ui";

// Leave time for successive native taps before committing the single-tap action.
const DOUBLE_TAP_MS = 450;
export function ZoomPage({
  children,
  width,
  height,
  tap,
  onZoom,
  active = true,
}: {
  children: React.ReactNode;
  width: number;
  height: number;
  tap: (x: number) => void;
  onZoom: (zoomed: boolean) => void;
  active?: boolean;
}) {
  const [scale, setScale] = useState(1),
    [offset, setOffset] = useState({ x: 0, y: 0 }),
    state = useRef({
      scale: 1,
      x: 0,
      y: 0,
      startScale: 1,
      distance: 0,
      startX: 0,
      startY: 0,
      lastTap: 0,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
    });
  function update(value: number, x = 0, y = 0) {
    const next = Math.max(1, Math.min(4, value)),
      maxX = (width * (next - 1)) / 2,
      maxY = (height * (next - 1)) / 2;
    state.current.scale = next;
    state.current.x = Math.max(-maxX, Math.min(maxX, x));
    state.current.y = Math.max(-maxY, Math.min(maxY, y));
    setScale(next);
    setOffset({ x: state.current.x, y: state.current.y });
    onZoom(next > 1);
  }
  const methods = useRef({ update, width, height });
  methods.current = { update, width, height };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (e, g) =>
        e.nativeEvent.touches.length > 1 ||
        (state.current.scale > 1 && (Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3)),
      onMoveShouldSetPanResponder: (e, g) =>
        e.nativeEvent.touches.length > 1 ||
        (state.current.scale > 1 && (Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3)),
      onPanResponderGrant: (e) => {
        const touches = e.nativeEvent.touches,
          s = state.current;
        s.startScale = s.scale;
        s.startX = s.x;
        s.startY = s.y;
        s.distance =
          touches.length > 1
            ? Math.hypot(
                touches[0].pageX - touches[1].pageX,
                touches[0].pageY - touches[1].pageY,
              )
            : 0;
      },
      onPanResponderMove: (e, g) => {
        const touches = e.nativeEvent.touches,
          s = state.current;
        if (touches.length > 1) {
          const d = Math.hypot(
            touches[0].pageX - touches[1].pageX,
            touches[0].pageY - touches[1].pageY,
          );
          if (!s.distance) {
            s.distance = d;
            s.startScale = s.scale;
          }
          methods.current.update((s.startScale * d) / s.distance, s.x, s.y);
        } else
          methods.current.update(s.scale, s.startX + g.dx, s.startY + g.dy);
      },
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;
  React.useEffect(() => () => clearTimeout(state.current.timer), []);
  React.useEffect(() => {
    if (state.current.scale !== 1) update(1);
  }, [active, width, height]);
  function pressed(e: GestureResponderEvent) {
    const now = Date.now(),
      x = e.nativeEvent.locationX,
      y = e.nativeEvent.locationY;
    if (now - state.current.lastTap < DOUBLE_TAP_MS) {
      clearTimeout(state.current.timer);
      state.current.lastTap = 0;
      const next = scale > 1 ? 1 : 2.5;
      update(next, (width / 2 - x) * (next - 1), (height / 2 - y) * (next - 1));
      return;
    }
    state.current.lastTap = now;
    state.current.timer = setTimeout(() => tap(x), DOUBLE_TAP_MS);
  }
  return (
    <View {...pan.panHandlers} style={{ width, height, overflow: "hidden" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Page, tap to show controls, double tap to zoom"
        accessibilityValue={{ text: Math.round(scale * 100) + "% zoom" }}
        accessibilityActions={[
          { name: "increment", label: "Zoom in" },
          { name: "decrement", label: "Zoom out" },
        ]}
        onAccessibilityAction={(e) =>
          update(
            e.nativeEvent.actionName === "increment"
              ? scale + 0.5
              : scale - 0.5,
          )
        }
        onPress={pressed}
        style={{ flex: 1 }}
      >
        <Animated.View
          style={{
            width,
            height,
            transform: [
              { translateX: offset.x },
              { translateY: offset.y },
              { scale },
            ],
          }}
        >
          {children}
        </Animated.View>
      </Pressable>
      {scale > 1 && (
        <View
          testID="zoom-percent"
          collapsable={false}
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            backgroundColor: "#0009",
            padding: 6,
            borderRadius: 4,
          }}
        >
          <Words kind="small" color="#FFF">
            {Math.round(scale * 100)}%
          </Words>
        </View>
      )}
    </View>
  );
}
