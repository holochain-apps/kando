<script lang="ts">
    import { svgIcons } from "./svgIcons"

    export let icon: string
    export let style: string = ""
    /** Any CSS color, a theme variable too. Empty: the color of the text around the icon. */
    export let color: string = ""
    export let size: string = "20px"

    /** The icon drawn inline in currentColor, so that it follows the text and the theme. */
    $: markup = (() => {
        const i = svgIcons[icon]
        if (!i) {
            console.log("missing icon for ", icon)
            return ""
        }
        const svg = i
            .replace(/(fill|stroke)="black"/g, '$1="currentColor"')
            .replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, "<svg$1")
            .replace(/<svg([^>]*?)\s(width|height)="[^"]*"/g, "<svg$1")
        const fill = /<svg[^>]*\sfill=/.test(svg) ? "" : ' fill="currentColor"'
        return svg.replace("<svg", `<svg${fill} width="${size}" height="${size}"`)
    })()
</script>

<div class="icon" style="{color ? `color:${color};` : ""}{style}">{@html markup}</div>

<style>
    .icon {
        /* app.css colors every div. An icon takes the color of its parent, or its own. */
        color: inherit;
        display: inline-flex;
        vertical-align: middle;
    }
    .icon :global(svg) {
        display: block;
    }
</style>
