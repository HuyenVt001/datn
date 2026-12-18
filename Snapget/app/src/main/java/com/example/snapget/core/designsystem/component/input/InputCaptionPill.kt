package com.example.snapget.core.designsystem.component.input

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.snapget.core.designsystem.component.sheet.CaptionItem
import com.example.snapget.core.designsystem.component.sheet.CaptionPillIcon
import com.example.snapget.core.designsystem.component.sheet.decorativeCaptions
import com.example.snapget.core.designsystem.skin.SkinTheme

// ⚠️ `Color.White` trong file nay la CO Y, KHONG doi sang token skin:
// chu/icon o day nam de len ANH hoac CAMERA cua nguoi dung nen phai trang
// that o MOI skin. Doi theo `SkinTheme.colors.textPrimary` thi skin nen sang
// se lam chung chim vao anh. Mau cua NEN app trong file nay van dung token.

/**
 * Pill nhap caption tren anh (asset: nen trang mo #80F0F0F0, CHU DEN 16sp — DESIGN.md muc 2).
 * Co [style] (chip chon tu Captions sheet) -> ve GIONG chip do: nen gradient + icon + mau chu,
 * rong theo noi dung, van sua chu duoc. null = pill trang mo mac dinh.
 * State hoisted: man hinh cha giu text de gui kem moment khi bam Send.
 */
@Composable
fun InputCaptionPill(
    text: String,
    onTextChange: (String) -> Unit,
    width: Dp = 250.dp,
    maxLength: Int = 30,
    placeholder: String = "Add a caption...",
    style: CaptionItem? = null,
) {
    if (style != null) {
        StyledCaptionInput(
            text = text,
            onTextChange = { if (it.length <= maxLength) onTextChange(it) },
            placeholder = placeholder,
            style = style,
        )
        return
    }

    Box(
        modifier = Modifier
            .width(width)
            .height(IntrinsicSize.Min), // optional: để chiều cao theo content
    ) {
        // ✅ Layer 1: Background blur
        Box(
            modifier = Modifier
                .matchParentSize()
                .background(
                    color = Color(0x80F0F0F0),
                    shape = SkinTheme.shapes.pill,
                )
                .blur(10.dp), // chỉ làm mờ nền
        )

        // ✅ Layer 2: Text input on top
        BasicTextField(
            value = text,
            onValueChange = {
                if (it.length <= maxLength) onTextChange(it)
            },
            singleLine = true,
            textStyle = TextStyle(
                color = Color.Black,
                fontSize = 16.sp,
            ),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            decorationBox = { innerTextField ->
                Box(
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (text.isEmpty()) {
                        Text(
                            text = placeholder,
                            color = Color.White,
                            style = MaterialTheme.typography.bodyLarge,
                        )
                    }
                    innerTextField()
                }
            },
        )
    }
}

/** Ban sua duoc cua `CaptionPill` — padding/typography giu khop voi chip trong sheet. */
@Composable
private fun StyledCaptionInput(
    text: String,
    onTextChange: (String) -> Unit,
    placeholder: String,
    style: CaptionItem,
) {
    val textStyle = MaterialTheme.typography.titleSmall.copy(color = style.textColor)
    Row(
        modifier = Modifier
            .background(brush = style.backgroundBrush, shape = SkinTheme.shapes.pill)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CaptionPillIcon(style)
        Spacer(Modifier.width(8.dp))
        BasicTextField(
            value = text,
            onValueChange = onTextChange,
            singleLine = true,
            textStyle = textStyle,
            cursorBrush = SolidColor(style.textColor),
            // Om theo noi dung nhu chip, dai ra khi go them
            modifier = Modifier.width(IntrinsicSize.Max),
            decorationBox = { innerTextField ->
                Box {
                    if (text.isEmpty()) {
                        Text(
                            text = placeholder,
                            style = textStyle.copy(color = style.textColor.copy(alpha = 0.7f)),
                        )
                    }
                    innerTextField()
                }
            },
        )
    }
}

@Preview(showBackground = true, backgroundColor = 0xFF1C1611)
@Composable
private fun InputCaptionPillStyledPreview() {
    val item = decorativeCaptions.first()
    var text by remember { mutableStateOf(item.title) }
    InputCaptionPill(text = text, onTextChange = { text = it }, style = item)
}

@Preview(showBackground = true, backgroundColor = 0xFF1C1611)
@Composable
fun InputCaptionPillWithPreview() {
    var text by remember { mutableStateOf("") }
    InputCaptionPill(text = text, onTextChange = { text = it }, width = 250.dp)
}
