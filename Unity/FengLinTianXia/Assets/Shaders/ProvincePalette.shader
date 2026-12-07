// 州郡着色：用 ID 贴图（R 通道 = 州郡 idx）查 256x1 调色板，叠加在底图上。
// _IdTex 必须是点采样、无压缩、线性空间（MapView.LoadIdMap 已按此设置）。
Shader "FengLin/ProvincePalette"
{
    Properties
    {
        _MainTex ("Base Map", 2D) = "white" {}
        _IdTex ("Province ID (R)", 2D) = "black" {}
        _PaletteTex ("Palette 256x1", 2D) = "black" {}
        _Strength ("Overlay Strength", Range(0,1)) = 1
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            sampler2D _MainTex; float4 _MainTex_ST;
            sampler2D _IdTex;
            sampler2D _PaletteTex;
            float _Strength;

            struct appdata { float4 vertex : POSITION; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };

            v2f vert (appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = v.uv;
                return o;
            }

            fixed4 frag (v2f i) : SV_Target
            {
                fixed4 baseCol = tex2D(_MainTex, TRANSFORM_TEX(i.uv, _MainTex));
                float id = tex2D(_IdTex, i.uv).r * 255.0;              // 0..255
                fixed4 pal = tex2D(_PaletteTex, float2((id + 0.5) / 256.0, 0.5));
                return fixed4(lerp(baseCol.rgb, pal.rgb, pal.a * _Strength), 1);
            }
            ENDCG
        }
    }
    FallBack Off
}
