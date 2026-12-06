// Generated public types. Import in the app, not the native compilation.
declare const pointer: unique symbol;
type Pointer<Record extends string, Const extends boolean> = {
  readonly [pointer]: readonly [Record, Const];
};

export type NLNodeRef = Pointer<"struct NLNode", false>;
export type size_t = number;
export type NLLengthUnit = 0 | 1;
export type NLFlexDirection = 0 | 1 | 2 | 3;
export type NLFlexWrap = 0 | 1 | 2;
export type NLJustification = 0 | 1 | 2 | 3 | 4 | 5;
export type NLAlignment = 0 | 1 | 2 | 3 | 4 | 5;
export type NLPositionType = 0 | 1 | 2;
export type NLOverflow = 0 | 1 | 2;
export type NLEdge = 0 | 1 | 2 | 3;

export interface API {
  NLNullNode(): NLNodeRef;
  NLNodeFromHandle(_pointerBits: number): NLNodeRef;
  NLParent(_node: NLNodeRef): NLNodeRef;
  NLFirstChild(_node: NLNodeRef): NLNodeRef;
  NLNextSibling(_node: NLNodeRef): NLNodeRef;
  NLChildCount(_node: NLNodeRef): size_t;
  NLAppendChild(_parent: NLNodeRef, _child: NLNodeRef): void;
  NLInsertBefore(_parent: NLNodeRef, _child: NLNodeRef, _before: NLNodeRef): void;
  NLRemoveChild(_parent: NLNodeRef, _child: NLNodeRef): void;
  NLSolve(_root: NLNodeRef, _width: number, _height: number): void;
  NLApplyLayout(_root: NLNodeRef): void;
  NLSetWidth(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetHeight(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetFlexGrow(_node: NLNodeRef, _value: number): void;
  NLSetFlexShrink(_node: NLNodeRef, _value: number): void;
  NLSetFlexBasis(_node: NLNodeRef, _points: number): void;
  NLSetFlexDirection(_node: NLNodeRef, _direction: NLFlexDirection): void;
  NLSetFlexWrap(_node: NLNodeRef, _wrap: NLFlexWrap): void;
  NLSetRowGap(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetColumnGap(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetJustifyContent(_node: NLNodeRef, _justification: NLJustification): void;
  NLSetAlignItems(_node: NLNodeRef, _alignment: NLAlignment): void;
  NLSetAlignSelf(_node: NLNodeRef, _alignment: NLAlignment): void;
  NLSetPositionType(_node: NLNodeRef, _type: NLPositionType): void;
  NLSetOverflow(_node: NLNodeRef, _value: NLOverflow): void;
  NLSetInset(_node: NLNodeRef, _edge: NLEdge, _value: number, _unit: NLLengthUnit): void;
  NLSetMargin(_node: NLNodeRef, _edge: NLEdge, _value: number, _unit: NLLengthUnit): void;
  NLSetPadding(_node: NLNodeRef, _edge: NLEdge, _value: number, _unit: NLLengthUnit): void;
  NLSetBorder(_node: NLNodeRef, _edge: NLEdge, _points: number): void;
  NLSetHidden(_node: NLNodeRef, _hidden: boolean): void;
  NLSetMinWidth(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetMaxWidth(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetMinHeight(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetMaxHeight(_node: NLNodeRef, _value: number, _unit: NLLengthUnit): void;
  NLSetAspectRatio(_node: NLNodeRef, _ratio: number): void;
  NLSetWebSizing(_node: NLNodeRef, _enabled: boolean): void;
  NLSetScale(_node: NLNodeRef, _pixelsPerPoint: number): void;
  readonly NLPoint: 0;
  readonly NLPercent: 1;
  readonly NLColumn: 0;
  readonly NLRow: 1;
  readonly NLRowReverse: 2;
  readonly NLColumnReverse: 3;
  readonly NLNoWrap: 0;
  readonly NLWrap: 1;
  readonly NLWrapReverse: 2;
  readonly NLJustifyStart: 0;
  readonly NLJustifyCenter: 1;
  readonly NLJustifyEnd: 2;
  readonly NLJustifySpaceBetween: 3;
  readonly NLJustifySpaceAround: 4;
  readonly NLJustifySpaceEvenly: 5;
  readonly NLAlignAuto: 0;
  readonly NLAlignStretch: 1;
  readonly NLAlignStart: 2;
  readonly NLAlignEnd: 3;
  readonly NLAlignCenter: 4;
  readonly NLAlignBaseline: 5;
  readonly NLAbsolute: 0;
  readonly NLRelative: 1;
  readonly NLStatic: 2;
  readonly NLOverflowVisible: 0;
  readonly NLOverflowHidden: 1;
  readonly NLOverflowScroll: 2;
  readonly NLLeft: 0;
  readonly NLRight: 1;
  readonly NLTop: 2;
  readonly NLBottom: 3;
}

declare global {
  var nitroLayout: API;
}
