interface Props {
    data: Record<string, unknown>;
}

/**
 * Renderiza structured data (JSON-LD). Escapa `<` para que un título o una
 * descripción con `</script>` no pueda cerrar la etiqueta.
 */
export const JsonLd = ({ data }: Props) => {
    const json = JSON.stringify(data).replace(/</g, "\\u003c");

    return (
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: json }}
        />
    );
};
