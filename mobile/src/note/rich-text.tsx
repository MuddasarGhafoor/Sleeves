import { View, type TextStyle } from "react-native";
import type { RichNode } from "@/lib/vault/rich";
import { FONTS, fontOf, Text } from "~/ui/text";

const MARKS: Record<string, TextStyle> = {
  bold: { fontFamily: FONTS.semibold },
  italic: { fontStyle: "italic" },
  underline: { textDecorationLine: "underline" },
  strike: { textDecorationLine: "line-through" },
};
const BIG: TextStyle = { ...fontOf("large", "semibold"), fontSize: 19.5, lineHeight: 26 };
const SMALL: TextStyle = { ...fontOf("base", "semibold"), fontSize: 16, lineHeight: 23 };

function Words({ nodes = [] }: { nodes?: RichNode[] }) {
  return nodes.map((node, index) => {
    if (node.type === "hardBreak") return "\n";
    const names = (node.marks ?? []).map((mark) => mark.type);
    if (names.length === 0) return node.text;
    const style = Object.assign({}, ...names.map((name) => MARKS[name]));
    // Both lines at once is one setting on phones.
    if (names.includes("underline") && names.includes("strike")) style.textDecorationLine = "underline line-through";
    return (
      <Text key={index} style={[style, { fontSize: undefined, lineHeight: undefined }]}>
        {node.text}
      </Text>
    );
  });
}

/** Formatted text for reading, on a card. Only the parts listed here are shown. */
export function RichText({ node }: { node: RichNode }) {
  switch (node.type) {
    case "doc":
      return node.content?.map((child, index) => <RichText key={index} node={child} />);
    case "bulletList":
    case "orderedList":
      return node.content?.map((item, index) => (
        <View key={index} style={{ flexDirection: "row" }}>
          <Text style={{ minWidth: 18, paddingRight: 4 }}>{node.type === "bulletList" ? "•" : `${Number(node.attrs?.start ?? 1) + index}.`}</Text>
          <View style={{ flex: 1 }}>
            {item.content?.map((child, at) => (
              <RichText key={at} node={child} />
            ))}
          </View>
        </View>
      ));
    default:
      return (
        <Text style={node.type === "heading" && (node.attrs?.level === 1 ? BIG : SMALL)}>
          <Words nodes={node.content} />
        </Text>
      );
  }
}
